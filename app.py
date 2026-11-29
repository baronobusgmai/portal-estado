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
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

from flask import Flask, abort, jsonify, render_template

BASE = Path(__file__).resolve().parent
DATA = BASE / "data"
NODES_FILE = DATA / "institutions.json"
LOG_FILE = DATA / "changelog.json"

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
    return {**node, "path": path, "children": children,
            "attention": bool(flags & {"en_funciones", "vacante"})}


# ----------------------------------------------------------------- web
def create_app() -> Flask:
    app = Flask(__name__)
    app.json.ensure_ascii = False

    @app.get("/")
    def index():
        return render_template("index.html", branches=BRANCHES, meta=store.log)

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
    return errors


def cmd_validate(_a) -> None:
    errs = validate()
    for e in errs:
        print("✗", e)
    print(f"{'✗ ' + str(len(errs)) + ' problemas' if errs else '✓ Datos válidos'} ({len(_read(NODES_FILE))} nodos)")
    sys.exit(1 if errs else 0)


def cmd_check_links(a) -> None:
    urls = sorted({(l["url"], n["id"]) for n in _read(NODES_FILE) for l in n["links"]})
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


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("serve"); s.add_argument("--host", default="127.0.0.1"); s.add_argument("--port", type=int, default=5000)
    s.add_argument("--debug", action="store_true")
    s.set_defaults(fn=lambda a: create_app().run(host=a.host, port=a.port, debug=a.debug))

    s = sub.add_parser("list"); s.add_argument("--branch"); s.set_defaults(fn=cmd_list)

    s = sub.add_parser("set", help="cambia el titular de un cargo")
    s.add_argument("node"); s.add_argument("--name", required=True); s.add_argument("--role")
    s.add_argument("--since", help="fecha de toma de posesión (AAAA-MM-DD)")
    s.add_argument("--status", default="titular", choices=sorted(STATUSES)); s.add_argument("--note")
    s.set_defaults(fn=cmd_set)

    s = sub.add_parser("vacate", help="deja un cargo vacante")
    s.add_argument("node"); s.add_argument("--role"); s.add_argument("--date"); s.add_argument("--note")
    s.set_defaults(fn=cmd_vacate)

    sub.add_parser("validate").set_defaults(fn=cmd_validate)
    s = sub.add_parser("check-links"); s.add_argument("--timeout", type=int, default=10); s.set_defaults(fn=cmd_check_links)

    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
