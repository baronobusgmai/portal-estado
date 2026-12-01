#!/usr/bin/env python3
"""Portal institucional del Estado español.

Aplicación dirigida por datos: toda la información vive en data/*.json.
Uso:
    python3 app.py serve                    # arranca el portal en http://127.0.0.1:5000
    python3 app.py list [--branch X]        # lista nodos y titulares
    python3 app.py set NODO --name "..."    # cambia un titular (guarda historial)
    python3 app.py vacate NODO              # deja un cargo vacante
    python3 app.py validate                 # comprueba la integridad de los datos
    python3 app.py check-links              # comprueba que los enlaces responden (requiere red)
    python3 app.py apply cambios.json       # aplica varios cambios de titulares de una vez
    python3 app.py refresh                  # valida + comprueba enlaces + guarda data/health.json
    python3 app.py fetch-flags              # descarga banderas oficiales (Wikimedia Commons)
    python3 app.py results --escrutado 45 pp=130 psoe=118   # resultados en directo (el portal se actualiza solo)
    python3 app.py install-timer            # instala servicio y refresco diario (systemd --user)
"""
from __future__ import annotations

import argparse
import json
import hmac
import os
import re
import threading
import time
from html.parser import HTMLParser
import shutil
import sys
import tempfile
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlparse

from flask import Flask, Response, abort, jsonify, render_template, request, send_from_directory

import flags

BASE = Path(__file__).resolve().parent
SEED = BASE / "data"
DATA = Path(os.environ["PORTAL_DATA_DIR"]) if os.environ.get("PORTAL_DATA_DIR") else SEED


def seed_data(force: bool = False, only: str = "") -> list[str]:
    """Con PORTAL_DATA_DIR (disco persistente) copia los JSON semilla que falten (o todos con force)."""
    done = []
    if DATA == SEED:
        return done
    DATA.mkdir(parents=True, exist_ok=True)
    for f in SEED.glob("*.json"):
        if only and f.name != only:
            continue
        dst = DATA / f.name
        if force or not dst.exists():
            shutil.copy2(f, dst); done.append(f.name)
    return done


seed_data()
NODES_FILE = DATA / "institutions.json"
LOG_FILE = DATA / "changelog.json"
HEALTH_FILE = DATA / "health.json"
AUTO_FILE = DATA / "autonomias.json"
PARTY_FILE = DATA / "partidos.json"
LINKS_FILE = DATA / "enlaces.json"
WORLD_FILE = DATA / "mundo.json"
DIP_FILE = DATA / "diputados.json"
TRANS_FILE = DATA / "transicion.json"
HIST_FILE = DATA / "historia.json"
LEG_FILE = DATA / "legislaturas.json"
DATOS_FILE = DATA / "datos.json"
RESULTS_FILE = DATA / "resultados.json"
FLAG_DIR = BASE / "static" / "flags"
CONGRESS_SEATS = 350

BRANCHES = {  # id -> (etiqueta, color)
    "corona": ("La Corona", "#8a6d1d"),
    "legislativo": ("Poder Legislativo", "#2b5aa0"),
    "ejecutivo": ("Poder Ejecutivo", "#2f6f3e"),
    "judicial": ("Poder Judicial", "#9b2335"),
    "constitucional": ("Tribunal Constitucional", "#5b3f9a"),
    "otros": ("Otros órganos constitucionales", "#3b6e8f"),
    "territorial": ("Organización territorial", "#1f5b4a"),
    "militar": ("Fuerzas Armadas", "#8a5a14"),
    "seguridad": ("Seguridad pública", "#35506b"),
    "electoral": ("Proceso electoral", "#6b4a2b"),
}
STATUSES = {"titular", "en_funciones", "vacante"}
DATE_RE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")


# ----------------------------------------------------------------- datos
def _read(path: Path):
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def _write(path: Path, payload) -> None:
    """Escritura atómica con copia de seguridad."""
    if path.exists():
        backups = DATA / "backups"
        backups.mkdir(exist_ok=True)
        shutil.copy2(path, backups / f"{path.stem}.{date.today().isoformat()}.bak.json")
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False, suffix=".tmp") as tmp:
        json.dump(payload, tmp, ensure_ascii=False, indent=1)
        tmp.write("\n")
    Path(tmp.name).replace(path)


class Store:
    """Carga los JSON y los recarga solos si cambian en disco."""

    def __init__(self) -> None:
        self._mtime: tuple[float, float] | None = None
        self._nodes: list[dict] = []
        self._log: dict = {}

    def _refresh(self) -> None:
        m = (NODES_FILE.stat().st_mtime, LOG_FILE.stat().st_mtime)
        if m != self._mtime:
            self._nodes = sorted(_read(NODES_FILE), key=lambda n: (n.get("order", 0), n["name"]))
            self._log = _read(LOG_FILE)
            self._mtime = m

    @property
    def nodes(self) -> list[dict]:
        self._refresh()
        return self._nodes

    @property
    def log(self) -> dict:
        self._refresh()
        return self._log

    def get(self, node_id: str) -> dict | None:
        return next((n for n in self.nodes if n["id"] == node_id), None)


store = Store()

_cache: dict = {}


def cached(path: Path):
    """Lee un JSON y lo recarga solo si cambia en disco."""
    m = path.stat().st_mtime
    hit = _cache.get(path)
    if not hit or hit[0] != m:
        _cache[path] = (m, _read(path))
    return _cache[path][1]


def flag_file(node_id: str):
    for ext in ("svg", "png", "webp", "jpg"):
        p = FLAG_DIR / f"{node_id}.{ext}"
        if p.exists():
            return p
    return None


def extras() -> dict:
    autos = cached(AUTO_FILE)
    for k, v in autos.items():
        v["flag_oficial"] = flag_file(k) is not None
    banners = {}
    bf = BASE / "static" / "img" / "banners" / "credits.json"
    if bf.exists():
        banners = {k: v for k, v in cached(bf).items() if (BASE / "static" / "img" / "banners" / f"{k}.jpg").exists()}
    return {"banners": banners, "version": 2, "autonomias": autos, **{k: v for k, v in cached(PARTY_FILE).items()},
            "enlaces": cached(LINKS_FILE)}


def enrich(node: dict) -> dict:
    """Añade ruta (breadcrumb), hijos y estado agregado."""
    by_id = {n["id"]: n for n in store.nodes}
    path, cur = [], node
    while cur.get("parent"):
        cur = by_id.get(cur["parent"])
        if not cur:
            break
        path.insert(0, {"id": cur["id"], "name": cur["name"]})
    children = [c["id"] for c in store.nodes if c.get("parent") == node["id"]]
    flags = {h["status"] for h in node["holders"]}
    auto = cached(AUTO_FILE).get(node["id"])
    links = list(node["links"])
    if auto:
        if auto["parlamento"].get("url"):
            links.append({"label": auto["parlamento"]["nombre"], "url": auto["parlamento"]["url"]})
        links.append({"label": "Wikipedia", "url": auto["wiki"]})
    return {**node, "links": links, "path": path, "children": children,
            "attention": bool(flags & {"en_funciones", "vacante"}),
            "flag": f"/flag/{node['id']}" if auto or node["id"] == "espana" else None}


# ----------------------------------------------------------------- acceso de administrador
def is_admin() -> bool:
    """En local: solo 127.0.0.1. En un servidor público (Render o PORTAL_PUBLIC=1): solo con la clave PORTAL_ADMIN_TOKEN."""
    public = bool(os.environ.get("RENDER") or os.environ.get("PORTAL_PUBLIC"))
    tok = os.environ.get("PORTAL_ADMIN_TOKEN", "")
    if tok and hmac.compare_digest(request.headers.get("X-Admin-Token", ""), tok):
        return True
    return (not public) and request.remote_addr in ("127.0.0.1", "::1")


_auto_started = False
_kick = {"t": 0.0}


def start_auto_thread() -> None:
    global _auto_started
    if not _auto_started:
        _auto_started = True
        threading.Thread(target=auto_loop, daemon=True).start()


def boot_auto_from_env() -> None:
    """PORTAL_AUTO_URL activa el modo automático al arrancar (necesario en Render: el disco es efímero)."""
    url = os.environ.get("PORTAL_AUTO_URL")
    if not url:
        return
    with _rlock:
        doc = _read(RESULTS_FILE)
        doc.setdefault("auto", {}).update(activo=True, url=url, intervalo=max(60, int(os.environ.get("PORTAL_AUTO_INTERVAL", "120"))))
        _write(RESULTS_FILE, doc)
    start_auto_thread()


# ----------------------------------------------------------------- resultados
ALIAS = {"cc": "cca", "ehbildu": "bildu", "eh": "bildu", "junts": "junts", "juntsxcat": "junts", "ciu": "junts", "unp": "upn",
         "sumar": "sumar", "vox": "vox", "pp": "pp", "psoe": "psoe", "erc": "erc", "pnv": "pnv", "bng": "bng", "podemos": "podemos",
         "amplio": "frente-amplio", "frenteamplio": "frente-amplio", "fa": "frente-amplio", "adelante": "adelante", "andalucia": "adelante"}
_rlock = threading.Lock()


def parse_seats(text: str) -> dict:
    """'PP 137, PSOE: 121 · Vox=33' -> {'pp': 137, ...}. Ignora lo que no reconoce."""
    ids = {p["id"] for p in cached(PARTY_FILE)["partidos"]}
    out = {}
    for name, num in re.findall(r"([A-Za-zÁÉÍÓÚÜÑáéíóúüñ\-\.]+)\s*[:=\-]?\s*(\d{1,3})(?!\d)", text):
        k = re.sub(r"[^a-z]", "", name.lower().replace("ñ", "n"))
        k = ALIAS.get(k, k)
        if k in ids:
            out[k] = int(num)
    return out


def save_results(update: dict, note_source: str = "", origen: str = "manual") -> dict:
    """Valida y guarda resultados (parcial: solo cambia lo que llega)."""
    with _rlock:
        doc = _read(RESULTS_FILE)
        ids = {p["id"] for p in _read(PARTY_FILE)["partidos"]}
        if update.get("reset"):
            doc.update(estado="sin_datos", escrutado=None, participacion=None, fuente="", partidos={}, actualizado=None)
            if origen == "manual" and doc.get("auto", {}).get("activo"):
                doc["auto"]["activo"] = False
                doc["auto"]["ultimo_estado"] = "Pausado: resultados vaciados a mano"
            _write(RESULTS_FILE, doc)
            _log("congreso", "Resultados vaciados (reinicio manual)", date.today().isoformat())
            return doc
        for k in ("escrutado", "participacion"):
            if update.get(k) not in (None, ""):
                v = float(update[k])
                if not 0 <= v <= 100:
                    raise ValueError(f"{k} debe estar entre 0 y 100")
                doc[k] = v
        if update.get("estado"):
            if update["estado"] not in ("sin_datos", "provisional", "definitivo"):
                raise ValueError("estado no válido")
            doc["estado"] = update["estado"]
        if update.get("fuente") is not None:
            doc["fuente"] = str(update["fuente"])[:200]
        for pid, vals in (update.get("partidos") or {}).items():
            if pid not in ids:
                raise ValueError(f"partido desconocido: {pid}")
            cur = doc["partidos"].setdefault(pid, {})
            for f, lim in (("escanos", CONGRESS_SEATS), ("votos", 10**8), ("pct", 100)):
                if vals.get(f) not in (None, ""):
                    v = float(vals[f]) if f == "pct" else int(vals[f])
                    if not 0 <= v <= lim:
                        raise ValueError(f"{pid}.{f} fuera de rango")
                    cur[f] = v
        total = sum((v.get("escanos") or 0) for v in doc["partidos"].values())
        if total > CONGRESS_SEATS:
            raise ValueError(f"Los escaños suman {total}; el máximo es {CONGRESS_SEATS}")
        if doc["estado"] == "sin_datos" and (total or doc.get("escrutado")):
            doc["estado"] = "provisional"
        doc["actualizado"] = datetime.now().astimezone().isoformat(timespec="seconds")
        if origen == "manual" and doc.get("auto", {}).get("activo"):
            doc["auto"]["activo"] = False  # una edición manual pausa el modo automático para no pisarla
            doc["auto"]["ultimo_estado"] = "Pausado: se guardaron cifras a mano"
        _write(RESULTS_FILE, doc)
        top = sorted(((v.get("escanos") or 0, k) for k, v in doc["partidos"].items()), reverse=True)[:4]
        _log("congreso", f"Escrutinio {doc.get('escrutado') if doc.get('escrutado') is not None else '?'}% · " +
             " · ".join(f"{k.upper()} {n}" for n, k in top if n) + (f" ({note_source})" if note_source else ""),
             date.today().isoformat())
        return doc



# ----------------------------------------------------------------- actualización automática (webs no oficiales)
class _Cells(HTMLParser):
    """Recoge filas de tablas (lista de celdas), elementos de lista y líneas de texto."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows, self.lines, self._row, self._cell, self._in = [], [], None, None, 0
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"): self._skip += 1
        if tag == "tr": self._row = []
        if tag in ("td", "th"): self._cell = []; self._in += 1
        if tag in ("br", "li", "p", "div", "tr", "h1", "h2", "h3"): self.lines.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"): self._skip = max(0, self._skip - 1)
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row.append(" ".join("".join(self._cell).split())); self._cell = None; self._in -= 1
        if tag == "tr" and self._row:
            self.rows.append(self._row); self._row = None

    def handle_data(self, data):
        if self._skip: return
        if self._cell is not None: self._cell.append(data)
        self.lines.append(data)


def fetch_html(url: str, timeout: int = 20) -> str:
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.netloc:
        raise ValueError("URL no válida")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (portal-estado, uso personal)", "Accept-Language": "es"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(3_000_000).decode(r.headers.get_content_charset() or "utf-8", "replace")


def _pid(text: str):
    ids = {p["id"] for p in cached(PARTY_FILE)["partidos"]}
    k = re.sub(r"[^a-z]", "", text.lower().replace("ñ", "n"))
    k = ALIAS.get(k, k)
    return k if k in ids else None


def extract_results(html: str) -> dict:
    """Extrae escaños (y, si puede, %) de tablas o listas. Descarta si es idéntico a la referencia 2023."""
    p = _Cells(); p.feed(html)
    base = {x["id"]: x.get("escanos_2023") for x in cached(PARTY_FILE)["partidos"] if x.get("escanos_2023")}
    found, pct, notes = {}, {}, []
    header = []
    for row in p.rows:
        if any(re.search(r"esca|diput", c, re.I) for c in row) and not any(_pid(c) for c in row):
            header = row
        pid = next((_pid(c) for c in row[:3] if _pid(c)), None)
        if not pid: continue
        ints = [(i, int(c)) for i, c in enumerate(row) if re.fullmatch(r"\d{1,3}", c.strip()) and int(c) <= CONGRESS_SEATS]
        col = next((i for i, h in enumerate(header) if re.search(r"2026|esca|diput", h, re.I)), None)
        pick = next((v for i, v in ints if i == col), None) if col is not None else None
        if pick is None and ints: pick = ints[0][1]
        if pick is not None: found.setdefault(pid, pick)
        pc = next((float(c.replace("%", "").replace(",", ".")) for i, c in enumerate(row)
                   if re.fullmatch(r"\d{1,2}[,.]\d{1,2}\s*%?", c.strip()) and i != 0), None)
        if pc is not None: pct.setdefault(pid, pc)
    if len(found) < 3:  # listas / texto libre
        text = "".join(p.lines)
        for k, n in parse_seats(text).items(): found.setdefault(k, n)
    txt = " ".join("".join(p.lines).split())
    esc = re.search(r"(\d{1,3}(?:[,.]\d+)?)\s*%\s*(?:del\s+)?(?:escrutad|escrutinio)", txt, re.I) or re.search(r"escrutad[oa]s?\D{0,25}(\d{1,3}(?:[,.]\d+)?)\s*%", txt, re.I)
    par = re.search(r"participaci[oó]n\D{0,25}(\d{1,3}(?:[,.]\d+)?)\s*%", txt, re.I)
    num = lambda m: float(m.group(1).replace(",", ".")) if m else None
    out = {"partidos": {k: {"escanos": v} for k, v in found.items()}, "escrutado": num(esc), "participacion": num(par), "notas": notes}
    for k, v in pct.items():
        if k in out["partidos"]: out["partidos"][k]["pct"] = v
    tot = sum(found.values())
    if out["escrutado"] is None and os.environ.get("PORTAL_AUTO_STRICT", "1") != "0":
        notes.append("La página no indica el % escrutado: parece un simulador o una referencia, no un recuento. No se acepta.")
    if len(found) < 3: notes.append("Menos de 3 partidos reconocidos: no parece una tabla de resultados.")
    elif tot > CONGRESS_SEATS: notes.append(f"Los escaños suman {tot} (>350): lectura descartada.")
    elif all(base.get(k) == v for k, v in found.items()) and len(found) >= 3: notes.append("Coincide con la referencia 2023: la web aún no tiene resultados 2026.")
    out["valido"] = not notes
    return out


def auto_once(force: bool = False) -> str:
    doc = _read(RESULTS_FILE); au = doc.get("auto", {})
    if not (au.get("activo") or force): return "inactivo"
    if doc["estado"] == "definitivo" and not force: return "definitivo: no se actualiza"
    try:
        res = extract_results(fetch_html(au["url"]))
        msg = "OK" if res["valido"] else " ".join(res["notas"])
        if res["valido"]:
            cur = {k: v.get("escanos") for k, v in doc["partidos"].items()}
            new = {k: v["escanos"] for k, v in res["partidos"].items()}
            if new != {k: cur.get(k) for k in new} or (res["escrutado"] is not None and res["escrutado"] != doc.get("escrutado")):
                save_results({"escrutado": res["escrutado"], "participacion": res["participacion"], "estado": "provisional",
                              "fuente": f"AUTO · {urlparse(au['url']).netloc} (web no oficial, contrastar con Interior)",
                              "partidos": res["partidos"]}, f"auto {urlparse(au['url']).netloc}", origen="auto")
                msg = f"Actualizado ({len(new)} partidos)"
            else:
                msg = "Sin cambios"
    except Exception as e:
        msg = f"Error: {type(e).__name__}: {e}"
    with _rlock:
        doc = _read(RESULTS_FILE); doc.setdefault("auto", {})
        doc["auto"]["ultimo_intento"] = datetime.now().astimezone().isoformat(timespec="seconds"); doc["auto"]["ultimo_estado"] = msg
        _write(RESULTS_FILE, doc)
    return msg


def auto_loop() -> None:
    while True:
        try:
            au = _read(RESULTS_FILE).get("auto", {})
            if au.get("activo"):
                auto_once()
            time.sleep(max(60, int(au.get("intervalo", 120))))
        except Exception:
            time.sleep(120)


# ----------------------------------------------------------------- web
def create_app() -> Flask:
    app = Flask(__name__)
    app.json.ensure_ascii = False
    app.config["TEMPLATES_AUTO_RELOAD"] = True
    boot_auto_from_env()
    app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0

    @app.get("/")
    def index():
        health = _read(HEALTH_FILE) if HEALTH_FILE.exists() else {}
        return render_template("index.html", branches=BRANCHES, meta=store.log, health=health)

    @app.get("/api/nodes")
    def api_nodes():
        return jsonify({"branches": [{"id": k, "label": v[0], "color": v[1]} for k, v in BRANCHES.items()],
                        "nodes": [enrich(n) for n in store.nodes],
                        "meta": {"last_review": store.log.get("last_review"), "note": store.log.get("note")}})

    @app.get("/api/node/<node_id>")
    def api_node(node_id: str):
        node = store.get(node_id)
        if not node:
            abort(404)
        return jsonify(enrich(node))

    @app.get("/api/changelog")
    def api_changelog():
        entries = sorted(store.log.get("entries", []), key=lambda e: e["date"], reverse=True)
        return jsonify(entries)

    @app.get("/api/results")
    def api_results():
        doc = cached(RESULTS_FILE)
        base = {p["id"]: p.get("escanos_2023") for p in cached(PARTY_FILE)["partidos"]}
        local = is_admin()
        au = doc.get("auto", {})
        if au.get("activo") and time.time() - _kick["t"] > max(60, int(au.get("intervalo", 120))):
            _kick["t"] = time.time()
            threading.Thread(target=auto_once, daemon=True).start()
        resp = jsonify({**doc, "base2023": base, "can_edit": local, "server_time": datetime.now().astimezone().isoformat(timespec="seconds")})
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.post("/api/results/probe")
    def api_probe():
        if not is_admin():
            abort(403)
        url = (request.get_json(silent=True) or {}).get("url", "")
        try:
            return jsonify(extract_results(fetch_html(url)))
        except Exception as e:
            return jsonify({"error": f"{type(e).__name__}: {e}"}), 400

    @app.post("/api/results/auto")
    def api_auto():
        if not is_admin():
            abort(403)
        d = request.get_json(silent=True) or {}
        with _rlock:
            doc = _read(RESULTS_FILE); au = doc.setdefault("auto", {})
            if d.get("url"):
                u = urlparse(d["url"])
                if u.scheme not in ("http", "https") or not u.netloc:
                    return jsonify({"error": "URL no válida"}), 400
                au["url"] = d["url"]
            if d.get("intervalo"):
                au["intervalo"] = max(60, min(900, int(d["intervalo"])))
            au["activo"] = bool(d.get("activo"))
            au["ultimo_estado"] = "Activado" if au["activo"] else "Desactivado"
            _write(RESULTS_FILE, doc)
        if au["activo"]:
            threading.Thread(target=auto_once, daemon=True).start()
        return jsonify(au)

    @app.post("/api/results")
    def api_results_post():
        if not is_admin():
            abort(403)
        data = request.get_json(silent=True) or {}
        upd = {k: data.get(k) for k in ("escrutado", "participacion", "estado", "fuente", "reset")}
        upd["partidos"] = {k: v for k, v in (data.get("partidos") or {}).items()}
        if data.get("texto"):
            for k, n in parse_seats(data["texto"]).items():
                upd["partidos"].setdefault(k, {})["escanos"] = n
        try:
            doc = save_results(upd, "formulario web")
        except (ValueError, TypeError) as e:
            return jsonify({"error": str(e)}), 400
        return jsonify(doc)

    @app.get("/api/datos")
    def api_datos():
        return jsonify(cached(DATOS_FILE))

    @app.get("/api/legislaturas")
    def api_legislaturas():
        leg = json.loads(json.dumps(cached(LEG_FILE)))
        r = cached(RESULTS_FILE)
        if r.get("partidos"):
            m = {"frente-amplio": "izq", "sumar": "izq", "podemos": "izq", "bildu": "bildu", "junts": "junts"}
            esc = {}
            for k, v in r["partidos"].items():
                g = m.get(k, k if k in ("pp", "psoe", "vox", "erc", "pnv", "cs") else "otros")
                esc[g] = esc.get(g, 0) + (v.get("escanos") or 0)
            leg["elecciones"].append({"id": "2026", "nombre": "29-N 2026" + (" (provisional)" if r.get("estado") != "definitivo" else ""),
                                      "fecha": r.get("fecha_eleccion"), "participacion": r.get("participacion"), "escanos": esc})
        return jsonify(leg)

    @app.get("/api/export")
    def api_export():
        if not is_admin():
            abort(403)
        import io, zipfile
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(DATA.glob("*.json")):
                z.write(f, "data/" + f.name)
        return Response(buf.getvalue(), mimetype="application/zip", headers={"Content-Disposition": "attachment; filename=portal-data.zip", "Cache-Control": "no-store"})

    @app.get("/api/historia")
    def api_historia():
        return jsonify(cached(HIST_FILE))

    @app.get("/api/cambios")
    def api_cambios():
        log = cached(LOG_FILE)
        nodes = {n["id"]: n["name"] for n in cached(NODES_FILE)}
        ents = [{**e, "nodo": nodes.get(e["node"], e["node"])} for e in log["entries"]]
        ents.sort(key=lambda e: e["date"], reverse=True)
        return jsonify({"last_review": log.get("last_review"), "note": log.get("note", ""), "entries": ents, "transicion": cached(TRANS_FILE)})

    @app.get("/api/diputados")
    def api_diputados():
        return jsonify(cached(DIP_FILE))

    @app.get("/api/world")
    def api_world():
        return jsonify(cached(WORLD_FILE))

    @app.get("/api/extra")
    def api_extra():
        return jsonify(extras())

    @app.get("/flag/<node_id>")
    def flag(node_id: str):
        f = flag_file(node_id)
        if f:
            return send_from_directory(FLAG_DIR, f.name, max_age=3600)
        svg = flags.svg(node_id)
        if not svg:
            abort(404)
        return Response(svg, mimetype="image/svg+xml", headers={"Cache-Control": "max-age=3600"})

    @app.get("/api/health")
    def api_health():
        return jsonify(_read(HEALTH_FILE) if HEALTH_FILE.exists() else {})

    @app.get("/healthz")
    def healthz():
        return {"status": "ok", "nodes": len(store.nodes)}

    return app


# ----------------------------------------------------------------- CLI
def _find_holder(node: dict, role: str | None) -> dict:
    holders = node["holders"]
    if not holders:
        sys.exit(f"'{node['id']}' no tiene cargos; añádelo editando data/institutions.json")
    if role:
        match = [h for h in holders if role.lower() in h["role"].lower()]
        if len(match) != 1:
            sys.exit(f"--role '{role}' no identifica un cargo único. Cargos: {[h['role'] for h in holders]}")
        return match[0]
    if len(holders) > 1:
        sys.exit(f"'{node['id']}' tiene varios cargos, indica --role. Cargos: {[h['role'] for h in holders]}")
    return holders[0]


def _check_date(value: str) -> str:
    if not DATE_RE.match(value):
        sys.exit(f"Fecha no válida: {value} (usa AAAA, AAAA-MM o AAAA-MM-DD)")
    return value


def _log(node_id: str, text: str, when: str) -> None:
    log = _read(LOG_FILE)
    log["entries"].append({"date": when, "node": node_id, "text": text})
    log["last_review"] = max(log.get("last_review", ""), when)
    _write(LOG_FILE, log)


DIP_GRUPO = {"fa": "frente-amplio", "bildu": "bildu", "cca": "cca", "adelante": "adelante"}


def _dip_find(doc: dict, q: str) -> dict:
    qn = re.sub(r"[^a-z0-9]+", "", q.lower())
    hits = [d for d in doc["diputados"] if d["id"] == q] or \
           [d for d in doc["diputados"] if qn and qn in re.sub(r"[^a-z0-9]+", "", (d["id"] + d["nombre"]).lower().replace("-", ""))]
    if len(hits) != 1:
        sys.exit(f"'{q}' coincide con {len(hits)} diputados" + (": " + ", ".join(h["id"] for h in hits[:8]) if hits else ""))
    return hits[0]


def cmd_dip(a) -> None:
    """Historial de cambios de diputados: baja, alta (sustituto), cargo, grupo, otro."""
    doc = _read(DIP_FILE)
    ret = doc["meta"]["retribuciones"]
    when = _check_date(a.fecha or date.today().isoformat())
    if a.tipo == "alta":
        if not (a.circ and a.grupo):
            sys.exit("alta requiere --circ y --grupo (y el nombre en el primer argumento)")
        base = re.sub(r"[^a-z0-9]+", "-", a.quien.lower()).strip("-")
        ind = ret["indemnizacion_madrid"] if a.circ == "Madrid" else ret["indemnizacion_resto"]
        d = {"id": base, "nombre": a.quien, "circ": a.circ, "grupo": a.grupo.lower(), "marca": "", "estado": "activo", "cargo": "", "nota": "",
             "historial": [{"fecha": when, "tipo": "alta", "detalle": a.detalle or "Toma posesión (sustituyendo vacante)",
                            "asignacion": ret["asignacion_constitucional"], "indemnizacion": ind, "complemento": 0}]}
        if any(x["id"] == base for x in doc["diputados"]):
            sys.exit("ya existe ese id")
        doc["diputados"].append(d)
    else:
        d = _dip_find(doc, a.quien)
        last = d["historial"][-1]
        ev = {"fecha": when, "tipo": a.tipo, "detalle": a.detalle or a.tipo, "asignacion": last["asignacion"],
              "indemnizacion": last["indemnizacion"], "complemento": last["complemento"]}
        if a.tipo == "baja":
            d["estado"] = "baja"; ev.update(asignacion=0, indemnizacion=0, complemento=0)
        elif a.tipo == "cargo":
            c = ret["complementos"].get(a.cargo or "")
            if not c:
                sys.exit("--cargo debe ser uno de: " + ", ".join(ret["complementos"]))
            d["cargo"] = a.cargo
            ev["complemento"] = round(sum(c.values()), 2)
            ev["detalle"] = a.detalle or f"Nombrado/a {a.cargo}"
        elif a.tipo == "grupo":
            if not a.grupo:
                sys.exit("--grupo requerido")
            d["grupo"] = a.grupo.lower()
        d["historial"].append(ev)
    doc["meta"]["actualizado"] = when
    _write(DIP_FILE, doc)
    _log("congreso", f"Diputados: {a.tipo} · {d['nombre']}" + (f" · {a.detalle}" if a.detalle else ""), when)
    print(f"OK · {d['nombre']} · {a.tipo} · {when}")


def cmd_reseed(a) -> None:
    done = seed_data(force=True, only=a.only or "")
    print("Restaurados desde la semilla:", ", ".join(done) or "(nada: PORTAL_DATA_DIR no está definido)")


def cmd_dip_check(a) -> None:
    """Cuadra la lista de diputados con los escaños de resultados.json y con el nº de escaños por provincia."""
    doc = _read(DIP_FILE)
    res = _read(RESULTS_FILE)["partidos"]
    act = [d for d in doc["diputados"] if d["estado"] == "activo"]
    print(f"Activos: {len(act)} (esperado {CONGRESS_SEATS})")
    cnt = {}
    for d in act:
        g = {"fa": "frente-amplio", "bildu": "bildu"}.get(d["grupo"], d["grupo"])
        cnt[g] = cnt.get(g, 0) + 1
    for k in sorted(set(cnt) | set(res)):
        e = (res.get(k) or {}).get("escanos")
        flag = "" if e is None or e == cnt.get(k, 0) else "  ← NO CUADRA"
        print(f"  {k:<14} lista {cnt.get(k, 0):>3} · resultados {e if e is not None else '—'}{flag}")
    circ = {}
    for d in act:
        circ[d["circ"]] = circ.get(d["circ"], 0) + 1
    print("Circunscripciones:", ", ".join(f"{c} {n}" for c, n in sorted(circ.items())))


def cmd_dip_import(a) -> None:
    """Sustituye la lista por una oficial (CSV con cabecera: nombre;circ;grupo;marca). Conserva el historial de quien ya existía."""
    import csv
    doc = _read(DIP_FILE)
    ret = doc["meta"]["retribuciones"]
    raw = open(a.file, encoding="utf-8-sig").read()
    delim = ";" if raw.splitlines()[0].count(";") >= raw.splitlines()[0].count(",") else ","
    rows = list(csv.DictReader(raw.splitlines(), delimiter=delim))
    old = {(re.sub(r"[^a-z]", "", d["nombre"].lower()), d["circ"]): d for d in doc["diputados"]}
    new, kept = [], 0
    for r in rows:
        key = (re.sub(r"[^a-z]", "", r["nombre"].lower()), r["circ"])
        if key in old:
            d = old[key]; d["grupo"] = r["grupo"].lower(); d["marca"] = r.get("marca", ""); d["nota"] = ""
            kept += 1
        else:
            base = re.sub(r"[^a-z0-9]+", "-", r["nombre"].lower()).strip("-")
            ind = ret["indemnizacion_madrid"] if r["circ"] == "Madrid" else ret["indemnizacion_resto"]
            d = {"id": base, "nombre": r["nombre"], "circ": r["circ"], "grupo": r["grupo"].lower(), "marca": r.get("marca", ""), "estado": "activo", "cargo": "", "nota": "",
                 "historial": [{"fecha": date.today().isoformat(), "tipo": "alta", "detalle": "Alta según lista oficial", "asignacion": ret["asignacion_constitucional"], "indemnizacion": ind, "complemento": 0}]}
        new.append(d)
    ids = [d["id"] for d in new]
    for i in set(ids):
        if ids.count(i) > 1:
            n = 0
            for d in new:
                if d["id"] == i:
                    n += 1
                    if n > 1:
                        d["id"] = f"{i}-{n}"
    removed = [d for k, d in old.items() if d not in new]
    doc["diputados"] = new
    doc["meta"].update(actualizado=date.today().isoformat(), fuente=f"Lista oficial importada de {Path(a.file).name}", aviso="Lista importada desde fichero: verificar con el BOE.")
    _write(DIP_FILE, doc)
    print(f"OK · {len(new)} diputados ({kept} conservan historial) · {len(removed)} de la lista anterior ya no figuran: " + ", ".join(d["nombre"] for d in removed[:10]))


def cmd_hito(a) -> None:
    """Actualiza la transición de Gobierno: un hito o el modo 'en funciones'."""
    doc = _read(TRANS_FILE)
    when = _check_date(a.fecha) if a.fecha else ""
    if a.hito == "en-funciones":
        doc["gobierno_en_funciones"] = a.estado != "hecho"
        if a.estado == "hecho":
            doc["fin"] = when or date.today().isoformat()
        txt = "Gobierno en funciones" if doc["gobierno_en_funciones"] else "Fin del Gobierno en funciones"
    else:
        h = next((x for x in doc["hitos"] if x["id"] == a.hito), None)
        if not h:
            sys.exit("Hito desconocido. Usa: en-funciones, " + ", ".join(x["id"] for x in doc["hitos"]))
        h["estado"] = a.estado
        if when:
            h["fecha"] = when
        if a.detalle:
            h["detalle"] = a.detalle
        txt = f"{h['titulo']}: {a.estado}" + (f" ({a.detalle})" if a.detalle else "")
    _write(TRANS_FILE, doc)
    _log("congreso", "Transición de Gobierno · " + txt, when or date.today().isoformat())
    print("OK ·", txt)


def cmd_set(a) -> None:
    nodes = _read(NODES_FILE)
    node = next((n for n in nodes if n["id"] == a.node), None)
    if not node:
        sys.exit(f"Nodo desconocido: {a.node}. Usa 'list' para ver los ids.")
    when = _check_date(a.since or date.today().isoformat())
    h = _find_holder(node, a.role)
    if a.status not in STATUSES:
        sys.exit(f"--status debe ser uno de {sorted(STATUSES)}")
    if h.get("name"):
        h.setdefault("history", []).insert(0, {"name": h["name"], "since": h.get("since"),
                                               "until": when, "note": h.get("note", "")})
    old = h.get("name") or "vacante"
    h.update(name=a.name, since=when, status=a.status, note=a.note or "")
    _write(NODES_FILE, nodes)
    _log(a.node, f"{h['role']}: {old} → {a.name}" + (f" ({a.status.replace('_', ' ')})" if a.status != "titular" else ""), when)
    print(f"OK · {node['name']} · {h['role']}: {old} → {a.name}")


def cmd_vacate(a) -> None:
    nodes = _read(NODES_FILE)
    node = next((n for n in nodes if n["id"] == a.node), None)
    if not node:
        sys.exit(f"Nodo desconocido: {a.node}")
    when = _check_date(a.date or date.today().isoformat())
    h = _find_holder(node, a.role)
    if h.get("name"):
        h.setdefault("history", []).insert(0, {"name": h["name"], "since": h.get("since"),
                                               "until": when, "note": h.get("note", "")})
    old = h.get("name") or "vacante"
    h.update(name=None, since=None, status="vacante", note=a.note or "")
    _write(NODES_FILE, nodes)
    _log(a.node, f"{h['role']}: {old} cesa; cargo vacante", when)
    print(f"OK · {node['name']} · {h['role']}: vacante")


def cmd_list(a) -> None:
    for n in store.nodes:
        if a.branch and n["branch"] != a.branch:
            continue
        who = "; ".join(f"{h['role']}: {h['name'] or 'VACANTE'}" for h in n["holders"])
        print(f"{n['id']:<24} {n['name']}" + (f"  ·  {who}" if who else ""))


def validate() -> list[str]:
    errors: list[str] = []
    nodes = _read(NODES_FILE)
    ids = [n["id"] for n in nodes]
    errors += [f"id duplicado: {i}" for i in {i for i in ids if ids.count(i) > 1}]
    for n in nodes:
        if n["branch"] not in BRANCHES:
            errors.append(f"{n['id']}: rama desconocida '{n['branch']}'")
        if n.get("parent") and n["parent"] not in ids:
            errors.append(f"{n['id']}: padre inexistente '{n['parent']}'")
        for h in n["holders"]:
            if h["status"] not in STATUSES:
                errors.append(f"{n['id']}: estado inválido '{h['status']}'")
            if h["status"] == "titular" and not h.get("name"):
                errors.append(f"{n['id']}: cargo '{h['role']}' titular sin nombre")
            for d in [h.get("since"), h.get("until")] + [x.get(k) for x in h.get("history", []) for k in ("since", "until")]:
                if d and not DATE_RE.match(d):
                    errors.append(f"{n['id']}: fecha inválida '{d}'")
        for l in n["links"]:
            u = urlparse(l["url"])
            if u.scheme not in ("http", "https") or not u.netloc:
                errors.append(f"{n['id']}: enlace inválido '{l['url']}'")
    autos, parties = _read(AUTO_FILE), _read(PARTY_FILE)["partidos"]
    pids = [p["id"] for p in parties]
    errors += [f"partido duplicado: {i}" for i in {i for i in pids if pids.count(i) > 1}]
    for year in ("2023", "2026"):
        tot = sum(p.get(f"escanos_{year}") or 0 for p in parties)
        if tot > CONGRESS_SEATS:
            errors.append(f"escaños {year}: suman {tot} (máximo {CONGRESS_SEATS})")
    for k, a in autos.items():
        if k not in ids:
            errors.append(f"autonomias.json: nodo inexistente '{k}'")
        if a.get("partido") and a["partido"].lower() not in pids and a["partido"].lower() != "psn-psoe":
            if not any(p["siglas"] == a["partido"] for p in parties):
                errors.append(f"{k}: partido desconocido '{a['partido']}'")
    res = _read(RESULTS_FILE)
    tot = sum((v.get("escanos") or 0) for v in res["partidos"].values())
    if tot > CONGRESS_SEATS:
        errors.append(f"resultados.json: escaños suman {tot}")
    errors += [f"resultados.json: partido desconocido '{k}'" for k in res["partidos"] if k not in pids]
    for g in _read(LINKS_FILE):
        for _label, url in g["links"]:
            u = urlparse(url)
            if u.scheme not in ("http", "https") or not u.netloc:
                errors.append(f"enlaces.json: enlace inválido '{url}'")
    w = _read(WORLD_FILE)
    ids = [c["id"] for c in w["paises"]]
    errors += [f"mundo.json: id duplicado '{i}'" for i in set(ids) if ids.count(i) > 1]
    for c in w["paises"]:
        errors += [f"mundo.json: {c['id']}: organización desconocida '{o}'" for o in c["orgs"] if o not in w["orgs"]]
    for a in _read(DATOS_FILE)["autonomicas"]:
        if sum(p["e"] for p in a["partidos"]) != a["total"]:
            errors.append(f"datos.json: {a['id']}: los escaños no suman {a['total']}")
    h = _read(HIST_FILE)
    cids = {c["id"] for c in h["conceptos"]}
    eras = {e["id"] for e in h["eras"]}
    for e in h["eventos"]:
        if e["era"] not in eras:
            errors.append(f"historia.json: era desconocida en '{e['titulo']}'")
        errors += [f"historia.json: concepto desconocido '{c}' en '{e['titulo']}'" for c in e["conceptos"] if c not in cids]
    tr = _read(TRANS_FILE)
    errors += [f"transicion.json: estado inválido en '{h['id']}'" for h in tr["hitos"] if h["estado"] not in ("pendiente", "hecho")]
    dd = _read(DIP_FILE)
    ids = [d["id"] for d in dd["diputados"]]
    errors += [f"diputados.json: id duplicado '{i}'" for i in set(ids) if ids.count(i) > 1]
    gids = {p["id"] for p in _read(PARTY_FILE)["partidos"]}
    for d in dd["diputados"]:
        if d["grupo"] not in gids and d["grupo"] != "frente-amplio" and d["grupo"] != "adelante":
            if d["grupo"] not in {"fa", "adelante", "psoe", "pp", "vox", "erc", "junts", "bildu", "pnv", "bng", "cca", "upn"}:
                errors.append(f"diputados.json: {d['id']}: grupo desconocido '{d['grupo']}'")
    return errors


def cmd_validate(_a) -> None:
    errs = validate()
    for e in errs:
        print("✗", e)
    print(f"{'✗ ' + str(len(errs)) + ' problemas' if errs else '✓ Datos válidos'} ({len(_read(NODES_FILE))} nodos)")
    sys.exit(1 if errs else 0)


def cmd_check_links(a) -> None:
    urls = all_links()
    bad = 0
    headers = {"User-Agent": "Mozilla/5.0 portal-estado link-check"}
    for url, nid in urls:
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=a.timeout) as r:
                status = r.status
        except urllib.error.HTTPError as e:
            status = e.code
        except Exception as e:  # red caída, TLS, DNS…
            status = f"ERR {type(e).__name__}"
        ok = isinstance(status, int) and status < 400
        bad += not ok
        print(f"{'✓' if ok else '✗'} {status}  {nid:<22} {url}")
    print(f"\n{len(urls) - bad}/{len(urls)} enlaces responden")
    sys.exit(1 if bad else 0)


def all_links() -> list[tuple[str, str]]:
    """(url, origen) de todos los enlaces: nodos, parlamentos autonómicos y enlaces generales."""
    out = {(l["url"], n["id"]) for n in _read(NODES_FILE) for l in n["links"]}
    out |= {(a["parlamento"]["url"], k) for k, a in _read(AUTO_FILE).items() if a["parlamento"].get("url")}
    out |= {(a["wiki"], k) for k, a in _read(AUTO_FILE).items()}
    out |= {(u, "enlaces") for g in _read(LINKS_FILE) for _l, u in g["links"]}
    out |= {(p["web"], "partido:" + p["id"]) for p in _read(PARTY_FILE)["partidos"]}
    out |= {(u, "datos:" + a["id"]) for a in _read(DATOS_FILE)["autonomicas"] for _, u in a["fuentes"]}
    out |= {(c["web"], "mundo:" + c["id"]) for c in _read(WORLD_FILE)["paises"] if c["web"].startswith("http")}
    return sorted(out)


def _probe(item):
    url, nid, timeout = item
    headers = {"User-Agent": "Mozilla/5.0 portal-estado link-check"}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout) as r:
            status = r.status
    except urllib.error.HTTPError as e:
        status = e.code
    except Exception as e:
        status = f"ERR {type(e).__name__}"
    # 403/429 suelen ser antibots de webs oficiales: no se cuentan como rotos
    ok = isinstance(status, int) and (status < 400 or status in (403, 429))
    return {"node": nid, "url": url, "status": status, "ok": ok}


def cmd_refresh(a) -> None:
    """Tarea diaria: valida datos, comprueba enlaces en paralelo y guarda data/health.json."""
    errs = validate()
    pairs = all_links()
    with ThreadPoolExecutor(max_workers=8) as ex:
        res = list(ex.map(_probe, [(u, i, a.timeout) for u, i in pairs]))
    broken = [r for r in res if not r["ok"]]
    offline = bool(res) and all(isinstance(r["status"], str) for r in res)  # ningún enlace respondió: sin red
    if offline:
        broken = []
        res = []
    nodes = _read(NODES_FILE)
    attention = [f"{n['id']}: {h['role']} ({h['status']})" for n in nodes for h in n["holders"] if h["status"] != "titular"]
    health = {"checked_at": datetime.now().isoformat(timespec="seconds"), "data_valid": not errs, "errors": errs,
              "offline": offline, "links_total": len(res), "links_ok": len(res) - len(broken), "broken": broken, "attention": attention}
    if offline:
        print("Sin red: se valida solo la estructura de datos; enlaces no comprobados.")
        old = _read(HEALTH_FILE) if HEALTH_FILE.exists() else {}
        health.update({k: old[k] for k in ("links_total", "links_ok", "broken") if k in old})
    _write(HEALTH_FILE, health)
    print(f"[{health['checked_at']}] datos {'válidos' if not errs else 'CON ERRORES'} · "
          f"enlaces {health['links_ok']}/{health['links_total']} · {len(attention)} cargos en funciones/vacantes")
    for b in broken:
        print("  ✗", b["status"], b["node"], b["url"])
    sys.exit(1 if errs else 0)


def cmd_apply(a) -> None:
    """Aplica un lote de cambios desde un JSON: [{"node","name","role","since","status","note"} | {"node","vacate":true,...}]"""
    changes = _read(Path(a.file))
    for c in changes:
        ns = argparse.Namespace(node=c["node"], role=c.get("role"), note=c.get("note"))
        if c.get("vacate"):
            ns.date = c.get("since")
            cmd_vacate(ns)
        else:
            ns.name, ns.since, ns.status = c["name"], c.get("since"), c.get("status", "titular")
            cmd_set(ns)
    errs = validate()
    print("✓ Datos válidos tras aplicar" if not errs else "✗ " + "; ".join(errs))
    sys.exit(1 if errs else 0)


def cmd_serve(a) -> None:
    start_auto_thread()  # actualización automática (si está activada en el portal)
    create_app().run(host=a.host, port=a.port, debug=a.debug, use_reloader=False)


def cmd_fetch_flags(a) -> None:
    """Descarga las banderas oficiales de Wikimedia Commons a static/flags/ (necesita red)."""
    from urllib.parse import quote
    FLAG_DIR.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": "portal-estado/1.0 (uso personal; banderas)"}
    got = 0
    for node_id, names in flags.COMMONS.items():
        if flag_file(node_id) and not a.force:
            got += 1
            continue
        for name in names:
            url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + quote(name)
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
                    data = r.read()
                if b"<svg" not in data[:2000]:
                    continue
                (FLAG_DIR / f"{node_id}.svg").write_bytes(data)
                print(f"✓ {node_id:<16} {name}")
                got += 1
                break
            except Exception as e:
                last = f"{type(e).__name__}"
        else:
            print(f"✗ {node_id:<16} sin descargar ({last}); se usa bandera esquemática")
    print(f"\n{got}/{len(flags.COMMONS)} banderas oficiales disponibles")


BANNER_QUERIES = {
    "corona": "Palacio Real de Madrid fachada",
    "legislativo": "Congreso de los Diputados Madrid fachada",
    "ejecutivo": "Palacio de la Moncloa",
    "judicial": "Tribunal Supremo Madrid edificio",
    "constitucional": "Tribunal Constitucional de España sede",
    "otros": "Palacio del Senado Madrid",
    "militar": "Cuartel General del Ejército Madrid Palacio de Buenavista",
    "seguridad": "Real Casa de Correos Madrid",
    "territorial": "Puerta del Sol Madrid",
}


def cmd_fetch_images(a) -> None:
    """Descarga fotos de edificios (Wikimedia Commons, licencias libres) y guarda su autoría."""
    import html as _html
    from urllib.parse import urlencode
    d = BASE / "static" / "img" / "banners"
    d.mkdir(parents=True, exist_ok=True)
    cf = d / "credits.json"
    credits = _read(cf) if cf.exists() else {}
    headers = {"User-Agent": "portal-estado/1.0 (uso personal; imagenes de edificios)"}
    for branch, query in BANNER_QUERIES.items():
        if branch in credits and (d / f"{branch}.jpg").exists() and not a.force:
            continue
        try:
            qs = urlencode({"action": "query", "format": "json", "generator": "search", "gsrnamespace": 6, "gsrlimit": 8,
                            "gsrsearch": query + " filetype:bitmap", "prop": "imageinfo", "iiprop": "url|mime|extmetadata",
                            "iiurlwidth": 1000})
            with urllib.request.urlopen(urllib.request.Request("https://commons.wikimedia.org/w/api.php?" + qs, headers=headers), timeout=20) as r:
                pages = sorted(json.load(r).get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
            pick = next((p for p in pages if p["imageinfo"][0].get("mime") == "image/jpeg" and p["imageinfo"][0].get("thumburl")), None)
            if not pick:
                print(f"✗ {branch:<14} sin resultados"); continue
            info = pick["imageinfo"][0]
            with urllib.request.urlopen(urllib.request.Request(info["thumburl"], headers=headers), timeout=30) as r:
                (d / f"{branch}.jpg").write_bytes(r.read())
            meta = info.get("extmetadata", {})
            strip = lambda k: re.sub(r"<[^>]+>", "", _html.unescape(meta.get(k, {}).get("value", ""))).strip()
            credits[branch] = {"title": pick["title"].replace("File:", ""), "page": info.get("descriptionurl"),
                               "artist": strip("Artist"), "license": strip("LicenseShortName")}
            print(f"✓ {branch:<14} {credits[branch]['title']}")
        except Exception as e:
            print(f"✗ {branch:<14} {type(e).__name__}")
    cf.write_text(json.dumps(credits, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\nRevisa las fotos en static/img/banners/ (la búsqueda es automática: borra las que no te gusten y relanza con --force).")


def cmd_results(a) -> None:
    """Carga resultados en directo: app.py results --escrutado 45.2 --participacion 61 pp=130 psoe=118 ..."""
    if getattr(a, "reset", False):
        save_results({"reset": True}, "terminal"); print("OK · resultados vaciados"); return
    upd = {"escrutado": a.escrutado, "participacion": a.participacion, "estado": a.estado, "fuente": a.fuente, "partidos": {}}
    text = " ".join(a.pairs)
    for k, n in parse_seats(text).items():
        upd["partidos"][k] = {"escanos": n}
    if a.pairs and not upd["partidos"] and a.estado is None and a.escrutado is None:
        sys.exit("No he reconocido ningún partido. Ejemplo: pp=130 psoe=118 vox=30 sumar=25")
    doc = save_results(upd, "terminal")
    tot = sum((v.get("escanos") or 0) for v in doc["partidos"].values())
    print(f"OK · escrutado {doc.get('escrutado')}% · escaños asignados {tot}/{CONGRESS_SEATS} · estado {doc['estado']}")


def cmd_seats(a) -> None:
    """Fija escaños del Congreso: app.py seats --year 2026 pp=135 psoe=120 ..."""
    if a.year == "2026":
        return cmd_results(argparse.Namespace(escrutado=None, participacion=None, estado=None, fuente=None, pairs=a.pairs))
    doc = _read(PARTY_FILE)
    by = {p["id"]: p for p in doc["partidos"]}
    for pair in a.pairs:
        k, _, v = pair.partition("=")
        if k.lower() not in by or not v.isdigit():
            sys.exit(f"Argumento no válido: {pair}. Partidos: {sorted(by)}")
        by[k.lower()][f"escanos_{a.year}"] = int(v)
    total = sum(p.get(f"escanos_{a.year}") or 0 for p in doc["partidos"])
    if total > CONGRESS_SEATS:
        sys.exit(f"Los escaños suman {total}; el máximo es {CONGRESS_SEATS}")
    _write(PARTY_FILE, doc)
    _log("congreso", f"Escaños {a.year} actualizados ({total}/{CONGRESS_SEATS})", date.today().isoformat())
    print(f"OK · escaños {a.year}: {total}/{CONGRESS_SEATS}" + ("" if total == CONGRESS_SEATS else "  (aún incompleto)"))


UNIT_SERVE = """[Unit]
Description=Portal institucional del Estado español

[Service]
WorkingDirectory={base}
ExecStart=/usr/bin/python3 {base}/app.py serve --port {port}
Restart=on-failure

[Install]
WantedBy=default.target
"""
UNIT_REFRESH = """[Unit]
Description=Refresco diario del portal del Estado

[Service]
Type=oneshot
WorkingDirectory={base}
ExecStart=/usr/bin/python3 {base}/app.py refresh
"""
UNIT_TIMER = """[Unit]
Description=Refresco diario del portal del Estado

[Timer]
OnCalendar=*-*-* {hour}:00
Persistent=true

[Install]
WantedBy=timers.target
"""


def cmd_install_timer(a) -> None:
    import subprocess
    d = Path.home() / ".config/systemd/user"
    d.mkdir(parents=True, exist_ok=True)
    fmt = dict(base=BASE, port=a.port, hour=a.hour)
    (d / "portal-estado.service").write_text(UNIT_SERVE.format(**fmt))
    (d / "portal-estado-refresh.service").write_text(UNIT_REFRESH.format(**fmt))
    (d / "portal-estado-refresh.timer").write_text(UNIT_TIMER.format(**fmt))
    for cmd in (["daemon-reload"], ["enable", "--now", "portal-estado.service"],
                ["enable", "--now", "portal-estado-refresh.timer"]):
        subprocess.run(["systemctl", "--user", *cmd], check=False)
    subprocess.run(["loginctl", "enable-linger", Path.home().name], check=False)
    print(f"✓ Portal en http://127.0.0.1:{a.port} · refresco diario a las {a.hour}:00 (persistente: si el PC estaba apagado, se ejecuta al encender)")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("serve"); s.add_argument("--host", default="127.0.0.1"); s.add_argument("--port", type=int, default=5000)
    s.add_argument("--debug", action="store_true")
    s.set_defaults(fn=cmd_serve)

    s = sub.add_parser("list"); s.add_argument("--branch"); s.set_defaults(fn=cmd_list)

    s = sub.add_parser("set", help="cambia el titular de un cargo")
    s.add_argument("node"); s.add_argument("--name", required=True); s.add_argument("--role")
    s.add_argument("--since", help="fecha de toma de posesión (AAAA-MM-DD)")
    s.add_argument("--status", default="titular", choices=sorted(STATUSES)); s.add_argument("--note")
    s.set_defaults(fn=cmd_set)

    s = sub.add_parser("vacate", help="deja un cargo vacante")
    s.add_argument("node"); s.add_argument("--role"); s.add_argument("--date"); s.add_argument("--note")
    s.set_defaults(fn=cmd_vacate)

    s = sub.add_parser("fetch-flags"); s.add_argument("--force", action="store_true"); s.set_defaults(fn=cmd_fetch_flags)
    s = sub.add_parser("fetch-images"); s.add_argument("--force", action="store_true"); s.set_defaults(fn=cmd_fetch_images)
    s = sub.add_parser("results"); s.add_argument("--escrutado", type=float); s.add_argument("--participacion", type=float)
    s.add_argument("--estado", choices=["sin_datos", "provisional", "definitivo"]); s.add_argument("--fuente"); s.add_argument("--reset", action="store_true"); s.add_argument("pairs", nargs="*")
    s.set_defaults(fn=cmd_results)
    s = sub.add_parser("seats"); s.add_argument("--year", required=True, choices=["2023", "2026"]); s.add_argument("pairs", nargs="+")
    s.set_defaults(fn=cmd_seats)

    s = sub.add_parser("dip", help="historial de diputados (alta/baja/cargo/grupo/otro)")
    s.add_argument("tipo", choices=["alta", "baja", "cargo", "grupo", "otro"]); s.add_argument("quien", help="id o parte del nombre (en 'alta', el nombre completo)")
    s.add_argument("--detalle"); s.add_argument("--fecha"); s.add_argument("--cargo"); s.add_argument("--circ"); s.add_argument("--grupo"); s.set_defaults(fn=cmd_dip)
    s = sub.add_parser("reseed", help="restaura los JSON desde la semilla (con PORTAL_DATA_DIR)"); s.add_argument("--only"); s.set_defaults(fn=cmd_reseed)
    sub.add_parser("dip-check", help="cuadra la lista de diputados con los resultados").set_defaults(fn=cmd_dip_check)
    s = sub.add_parser("dip-import", help="importa la lista oficial de diputados (CSV)"); s.add_argument("file"); s.set_defaults(fn=cmd_dip_import)
    s = sub.add_parser("hito", help="transición de Gobierno: hito o 'en-funciones'")
    s.add_argument("hito"); s.add_argument("--estado", choices=["pendiente", "hecho"], default="hecho"); s.add_argument("--fecha"); s.add_argument("--detalle"); s.set_defaults(fn=cmd_hito)
    sub.add_parser("validate").set_defaults(fn=cmd_validate)
    s = sub.add_parser("check-links"); s.add_argument("--timeout", type=int, default=10); s.set_defaults(fn=cmd_check_links)

    s = sub.add_parser("refresh"); s.add_argument("--timeout", type=int, default=10); s.set_defaults(fn=cmd_refresh)
    s = sub.add_parser("apply"); s.add_argument("file"); s.set_defaults(fn=cmd_apply)
    s = sub.add_parser("install-timer"); s.add_argument("--port", type=int, default=5000)
    s.add_argument("--hour", default="08", help="hora del refresco diario (HH)"); s.set_defaults(fn=cmd_install_timer)

    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
