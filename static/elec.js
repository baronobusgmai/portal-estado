(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ORDER = ["sumar", "podemos", "bildu", "erc", "bng", "psoe", "pnv", "cca", "junts", "upn", "pp", "vox"];
  const MAJ = 176, TOTAL = 350;
  const tok = () => { try { return sessionStorage.getItem("tok") || ""; } catch (e) { return ""; } };
  const HDR = (extra = {}) => ({ "X-Admin-Token": tok(), ...extra });

  document.addEventListener("portal:ready", () => {
    const P = window.Portal, el = P.el, ex = P.state.extra;
    const party = Object.fromEntries(ex.partidos.map(p => [p.id, p]));
    let R = null, offset = 0, lastUpd = null, view = "inst", coal = new Set(), seen = false;

    const s26 = id => R && R.partidos[id] && R.partidos[id].escanos != null ? R.partidos[id].escanos : null;
    const s23 = id => (R && R.base2023[id]) || 0;
    const hasData = () => ORDER.some(id => s26(id) != null);
    const fmt = (v, d = 1) => v == null ? "—" : Number(v).toLocaleString("es-ES", { maximumFractionDigits: (Number(v) > 99 && Number(v) < 100) ? 2 : d });
    const now = () => Date.now() + offset;

    // ---------- hemiciclo genérico
    function hemi(svg, parts) {
      svg.replaceChildren();
      const N = parts.reduce((a, p) => a + p.n, 0); if (!N) return;
      const rows = 10, r0 = 85, r1 = 190, step = (r1 - r0) / (rows - 1);
      const radii = Array.from({ length: rows }, (_, i) => r0 + i * step), S = radii.reduce((a, b) => a + b, 0);
      const per = radii.map(r => Math.round(TOTAL * r / S)); per[rows - 1] += TOTAL - per.reduce((a, b) => a + b, 0);
      const seats = [];
      radii.forEach((r, i) => { for (let j = 0; j < per[i]; j++) {
        const a = Math.PI - j * Math.PI / (per[i] - 1);
        seats.push({ a, i, x: 200 + r * Math.cos(a), y: 200 - r * Math.sin(a) }); } });
      seats.sort((u, v) => v.a - u.a || u.i - v.i);
      const NS = "http://www.w3.org/2000/svg", mk = (cx, cy, fill, t) => {
        const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", cx.toFixed(1)); c.setAttribute("cy", cy.toFixed(1)); c.setAttribute("r", 4.3); c.setAttribute("fill", fill);
        if (t) { const tt = document.createElementNS(NS, "title"); tt.textContent = t; c.append(tt); } svg.append(c); };
      let k = 0;
      parts.forEach(p => { for (let m = 0; m < p.n && k < TOTAL; m++, k++) mk(seats[k].x, seats[k].y, p.color, `${p.siglas}: ${p.n}`); });
      for (; k < TOTAL; k++) mk(seats[k].x, seats[k].y, "rgba(140,160,180,.22)");
      const ln = document.createElementNS(NS, "line"); ln.setAttribute("x1", 200); ln.setAttribute("x2", 200); ln.setAttribute("y1", 8); ln.setAttribute("y2", 205);
      ln.setAttribute("stroke", "rgba(240,160,48,.55)"); ln.setAttribute("stroke-dasharray", "3 4"); svg.append(ln);
    }

    // ---------- pintado
    function render() {
      if (!R) return;
      const data = hasData(), est = R.estado;
      const unverified = data && R.escrutado == null && est === "provisional";
      $("#e-estado").textContent = est === "sin_datos" ? "Sin resultados aún" : unverified ? "Datos sin verificar (sin % escrutado)" : est === "provisional" ? "Escrutinio provisional" : "Escrutinio definitivo";
      $("#e-estado").className = "estado " + (unverified ? "sin_datos" : est);
      $("#livedot").className = "live" + (est === "provisional" ? " on" : "");
      $("#e-sub").textContent = data ? `Fuente: ${R.fuente || "—"}` : "Los colegios cierran a las 20:00; el Ministerio del Interior publica los primeros resultados desde las 21:00.";
      $("#e-esc").textContent = R.escrutado == null ? "—" : fmt(R.escrutado) + " %";
      $("#e-escbar").style.width = (R.escrutado || 0) + "%";
      $("#e-par").textContent = R.participacion == null ? "—" : fmt(R.participacion) + " %";
      $("#e-parbar").style.width = (R.participacion || 0) + "%";
      const tot = ORDER.reduce((a, id) => a + (s26(id) || 0), 0);
      $("#e-asig").textContent = `${tot} / ${TOTAL}`; $("#e-asigbar").style.width = (tot / TOTAL * 100) + "%";
      $("#e-upd").textContent = R.actualizado ? new Date(R.actualizado).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "medium" }) : "sin datos";
      $("#e-src").textContent = R.fuente || "";
      const isAuto = (R.fuente || "").startsWith("AUTO");
      $("#e-auto").hidden = !isAuto;
      if (isAuto) $("#e-auto").textContent = "⚠ Datos automáticos de una web no oficial: contrasta con 29neleccionesgenerales.es";
      if (R.auto && $("#a-state")) $("#a-state").textContent = R.auto.ultimo_intento ? `${new Date(R.auto.ultimo_intento).toLocaleTimeString("es-ES")} · ${R.auto.ultimo_estado}` : (R.auto.ultimo_estado || "sin intentos");
      $("#strip-e").innerHTML = data ? `Escrutado: <b>${fmt(R.escrutado)}%</b>` : "Elecciones 29-N: <b>pendiente</b>";

      // hemiciclo (2026 si hay datos; si no, 2023 de referencia)
      const useId = data ? s26 : s23;
      const parts = ORDER.map(id => party[id]).filter(Boolean).map(p => ({ ...p, n: useId(p.id) || 0 })).filter(p => p.n);
      $("#e-hemi-t").textContent = data ? "· 2026 (provisional)" : "· referencia 2023";
      hemi($("#hemi2"), parts);
      $("#hemi2-c").replaceChildren(el("b", {}, data ? String(tot) : "350"),
        el("span", {}, data ? (tot >= MAJ ? "escaños asignados" : `escaños · mayoría absoluta ${MAJ}`) : "sin resultados (se muestra 2023)"));
      $("#legend2").replaceChildren(...parts.map(p => el("div", { class: "lg" }, el("i", { style: `background:${p.color}` }), el("b", {}, p.siglas), el("span", {}, String(p.n)))));

      // variación
      const rows = ORDER.filter(id => party[id] && (s23(id) || s26(id) != null));
      const mx = Math.max(1, ...rows.map(id => Math.abs((s26(id) ?? s23(id)) - s23(id))));
      $("#delta").replaceChildren(...rows.map(id => {
        const d = s26(id) == null ? null : s26(id) - s23(id);
        return el("div", { class: "dr" }, el("span", { class: "dn" }, party[id].siglas),
          el("div", { class: "db" }, d == null ? el("em", {}, `${s23(id)} (2023)`) :
            el("i", { class: d < 0 ? "neg" : "pos", style: `width:${Math.abs(d) / mx * 50}%;${d < 0 ? "right:50%" : "left:50%"};background:${party[id].color}` })),
          el("span", { class: "dv" }, d == null ? "" : `${s26(id)}  (${d > 0 ? "+" : ""}${d})`));
      }));

      // % voto
      const vp = ORDER.filter(id => R.partidos[id] && R.partidos[id].pct != null).sort((a, b) => R.partidos[b].pct - R.partidos[a].pct);
      $("#votes").replaceChildren(vp.length ? el("div", { class: "pb-bar tall" }, vp.map(id => el("i", { style: `flex:${R.partidos[id].pct};background:${party[id].color}`, title: `${party[id].siglas} ${fmt(R.partidos[id].pct)}%` }, R.partidos[id].pct > 4 ? party[id].siglas : "")))
        : el("p", { class: "vs" }, "Sin porcentajes todavía."),
        vp.length ? el("p", { class: "pb-l" }, vp.map(id => `${party[id].siglas} ${fmt(R.partidos[id].pct)}%`).join(" · ")) : null);
      drawCoal();
    }

    // ---------- simulador
    const cs = id => hasData() ? (s26(id) || 0) : s23(id);
    function drawCoal() {
      const ids = ORDER.filter(id => party[id] && cs(id) > 0);
      $("#coal-ch").replaceChildren(...ids.map(id => el("button", { class: "chip" + (coal.has(id) ? " on" : ""), style: `--p:${party[id].color}`,
        onclick: () => { coal.has(id) ? coal.delete(id) : coal.add(id); drawCoal(); } }, `${party[id].siglas} ${cs(id)}`)));
      const sum = [...coal].reduce((a, id) => a + cs(id), 0);
      $("#coal-fill").style.width = Math.min(100, sum / TOTAL * 100) + "%";
      $("#coal-fill").className = sum >= MAJ ? "ok" : "";
      $("#coal-txt").textContent = !coal.size ? `Elige partidos para sumar (${hasData() ? "escaños 2026 provisionales" : "escaños 2023, referencia"}).` :
        sum >= MAJ ? `${sum} escaños: mayoría absoluta (+${sum - MAJ}).` : `${sum} escaños: faltan ${MAJ - sum} para la mayoría absoluta (${MAJ}).`;
      const PRE = [["PP + Vox", ["pp", "vox"]], ["PP + Vox + UPN + CCa", ["pp", "vox", "upn", "cca"]],
        ["PSOE + Sumar", ["psoe", "sumar"]], ["PSOE + Sumar + ERC + Junts + Bildu + PNV + BNG + CCa", ["psoe", "sumar", "erc", "junts", "bildu", "pnv", "bng", "cca"]]];
      $("#coal-pre").replaceChildren(el("small", {}, "Combinaciones de ejemplo: "), ...PRE.map(([t, l]) => el("button", { class: "chip", onclick: () => { coal = new Set(l); drawCoal(); } }, t)),
        el("button", { class: "chip", onclick: () => { coal = new Set(); drawCoal(); } }, "Limpiar"));
    }

    // ---------- cuenta atrás
    function tick() {
      if (!R) return;
      const t = Date.parse(R.cierre_colegios), t2 = Date.parse(R.primeros_resultados), n = now();
      let lab = "", ms = 0;
      if (n < t) { lab = "Cierre de colegios en"; ms = t - n; }
      else if (n < t2 && !hasData()) { lab = "Primeros resultados en"; ms = t2 - n; }
      else { lab = hasData() ? "Datos actualizados" : "Esperando datos oficiales"; $("#e-cd-l").textContent = lab; $("#e-cd").textContent = hasData() ? "EN DIRECTO" : "…"; return; }
      const s = Math.floor(ms / 1000), p = v => String(v).padStart(2, "0");
      $("#e-cd-l").textContent = lab; $("#e-cd").textContent = `${p(Math.floor(s / 3600))}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}`;
    }
    setInterval(tick, 1000);

    // ---------- panel de actualización automática
    function buildAuto() {
      const SRC = [["eleccionesenespana.es (guía independiente)", "https://eleccionesenespana.es/resultados/"],
        ["politicheck.es", "https://politicheck.es/29n-resultados"], ["votomunicipal.es", "https://votomunicipal.es/resultados-elecciones-generales-2026/"]];
      const a = R.auto || {};
      $("#autobox").replaceChildren(
        el("h4", {}, "Actualización automática desde una web no oficial"),
        el("p", { class: "vs" }, "El portal lee la web cada pocos minutos y carga lo que encuentre. Primero pulsa «Probar ahora» para ver qué extrae. Si guardas cifras a mano, el modo automático se pausa."),
        el("div", { class: "arow" },
          el("label", {}, "Fuente", el("select", { id: "a-sel" }, [...SRC, ["Otra URL…", ""]].map(([t, u]) => el("option", { value: u, selected: u === a.url }, t)))),
          el("label", {}, "URL", el("input", { id: "a-url", type: "url", value: a.url || SRC[0][1], style: "width:380px" })),
          el("label", {}, "Cada (s)", el("input", { id: "a-int", type: "number", min: 60, max: 900, value: a.intervalo || 120, style: "width:80px" })),
          el("button", { class: "chip", id: "a-probe" }, "Probar ahora"),
          el("label", { class: "chk" }, el("input", { id: "a-on", type: "checkbox", checked: !!a.activo }), " Activar")),
        el("div", { id: "a-out", class: "a-out" }), el("p", { class: "vs" }, "Estado: ", el("b", { id: "a-state" }, "—")));
      $("#a-sel").addEventListener("change", e => { if (e.target.value) $("#a-url").value = e.target.value; });
      const post = (u, b) => fetch(u, { method: "POST", headers: HDR({ "Content-Type": "application/json" }), body: JSON.stringify(b) });
      $("#a-probe").addEventListener("click", async () => {
        $("#a-out").textContent = "Leyendo…";
        const r = await post("/api/results/probe", { url: $("#a-url").value }), j = await r.json();
        if (!r.ok) return ($("#a-out").textContent = "✗ " + j.error);
        const ps = Object.entries(j.partidos);
        $("#a-out").replaceChildren(el("p", { class: j.valido ? "okk" : "bad" }, j.valido ? "✓ Lectura válida" : "✗ " + j.notas.join(" ")),
          el("p", {}, ps.length ? ps.map(([k, v]) => `${(party[k] || {}).siglas || k} ${v.escanos}`).join(" · ") : "Ningún partido reconocido"),
          el("p", { class: "vs" }, `Escrutado: ${j.escrutado ?? "?"} % · Participación: ${j.participacion ?? "?"} %`));
      });
      $("#a-on").addEventListener("change", async e => { await post("/api/results/auto", { activo: e.target.checked, url: $("#a-url").value, intervalo: $("#a-int").value }); setTimeout(load, 2500); });
    }

    // ---------- modo escrutinio (formulario)
    function buildForm() {
      const f = $("#aform"), inp = (id, ph, w = 90) => el("input", { id, type: "number", step: "any", min: 0, placeholder: ph, style: `width:${w}px` });
      f.replaceChildren(
        el("div", { class: "arow" }, el("label", {}, "Escrutado %", inp("f-esc", "0-100")), el("label", {}, "Participación %", inp("f-par", "0-100")),
          el("label", {}, "Estado", el("select", { id: "f-est" }, ["provisional", "definitivo", "sin_datos"].map(v => el("option", { value: v }, v)))),
          el("label", {}, "Fuente", el("input", { id: "f-src", type: "text", placeholder: "29neleccionesgenerales.es", style: "width:210px" }))),
        el("div", { class: "agrid" }, ORDER.filter(id => party[id]).map(id => el("div", { class: "ap", style: `--p:${party[id].color}` },
          el("b", {}, party[id].siglas), el("input", { "data-p": id, "data-f": "escanos", type: "number", min: 0, max: 350, placeholder: "esc." }),
          el("input", { "data-p": id, "data-f": "pct", type: "number", step: "any", min: 0, max: 100, placeholder: "% voto" })))),
        el("label", { class: "paste" }, "O pega texto:", el("textarea", { id: "f-txt", rows: 2, placeholder: "PP 137, PSOE 121, Vox 33, Sumar 31 …" })),
        el("div", { class: "arow" }, el("button", { class: "chip on", id: "f-save" }, "Guardar y publicar"),
          el("button", { class: "chip", id: "f-reset", style: "border-color:#b3261e;color:#ff8a80" }, "Vaciar resultados"), el("span", { id: "f-msg", class: "vs" })));
      $("#f-reset").addEventListener("click", async () => {
        if (!confirm("¿Vaciar TODOS los resultados cargados y volver a «sin datos»?")) return;
        const r = await fetch("/api/results", { method: "POST", headers: HDR({ "Content-Type": "application/json" }), body: JSON.stringify({ reset: true }) });
        $("#f-msg").textContent = r.ok ? "✓ Vaciado" : "✗ " + r.status; load(); });
      $("#f-save").addEventListener("click", async () => {
        const body = { estado: $("#f-est").value, fuente: $("#f-src").value, texto: $("#f-txt").value, partidos: {} };
        if ($("#f-esc").value) body.escrutado = $("#f-esc").value; if ($("#f-par").value) body.participacion = $("#f-par").value;
        $$("#aform [data-p]").forEach(i => { if (i.value !== "") (body.partidos[i.dataset.p] ||= {})[i.dataset.f] = i.value; });
        const r = await fetch("/api/results", { method: "POST", headers: HDR({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
        const j = await r.json(); $("#f-msg").textContent = r.ok ? "✓ Guardado" : "✗ " + (j.error || r.status);
        if (r.ok) { $("#f-txt").value = ""; $$("#aform [data-p]").forEach(i => i.value = ""); load(); }
      });
    }

    // ---------- carga + sondeo periódico
    async function load() {
      try {
        const j = await (await fetch("/api/results", { cache: "no-store", headers: HDR() })).json();
        offset = Date.parse(j.server_time) - Date.now();
        const changed = lastUpd !== null && j.actualizado !== lastUpd;
        R = j; lastUpd = j.actualizado; render(); tick();
        if (j.can_edit && !seen) { $("#admin").hidden = false; buildForm(); buildAuto(); seen = true; }
        if (changed) toast("Resultados actualizados" + (j.escrutado != null ? ` · ${fmt(j.escrutado)}% escrutado` : ""));
      } catch (e) { /* servidor no disponible: se reintenta */ }
    }
    function toast(t) { const d = el("div", { class: "toast" }, t); document.body.append(d); setTimeout(() => d.classList.add("in"), 20); setTimeout(() => { d.classList.remove("in"); setTimeout(() => d.remove(), 400); }, 4500); }
    window.addEventListener("view", e => { view = e.detail; if (view === "elec") load(); });
    setInterval(() => { if (!document.hidden) load(); }, 15000);

    // ---------- contenido estático
    const TL = [["20:00", "Cierran los colegios electorales (península). Comienza el recuento.", "Según el calendario publicado por las fuentes citadas"],
      ["21:00", "El Ministerio del Interior empieza a publicar resultados provisionales en 29neleccionesgenerales.es.", "Fuente: guía eleccionesenespana.es citando Interior"],
      ["Madrugada", "El escrutinio provisional alcanza prácticamente el 100 %.", "Orientativo"],
      ["Días siguientes", "Las Juntas Electorales realizan el escrutinio general y la Junta Electoral Central proclama electos.", "Referencia general"],
      ["Hasta 25 días", "Constitución de las nuevas Cortes (art. 68.6 CE: se convocan dentro de los 25 días siguientes a las elecciones).", "Constitución Española"]];
    $("#timeline").replaceChildren(...TL.map(([h, t, s]) => el("li", {}, el("b", {}, h), el("span", {}, t), el("small", {}, s))));
    const HOW = [["350", "escaños del Congreso"], ["52", "circunscripciones: 50 provincias + Ceuta y Melilla"], ["D'Hondt", "sistema de reparto de escaños"],
      ["3 %", "umbral por circunscripción para entrar en el reparto"], ["176", "mayoría absoluta"], ["2 + pob.", "cada provincia elige mínimo 2 diputados; Ceuta y Melilla 1"]];
    $("#howto").replaceChildren(...HOW.map(([b, t]) => el("div", { class: "card" }, el("b", {}, b), el("span", {}, t))));
    const L = ex.enlaces.find(g => g.grupo.startsWith("Seguimiento"));
    if (L) $("#e-links").replaceChildren(...L.links.map(([l, u]) => el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, el("b", {}, l), el("span", {}, new URL(u).hostname.replace(/^www\./, "")))));
    const adm = document.getElementById("adm-link");
    if (adm) adm.addEventListener("click", ev => { ev.preventDefault(); const t = prompt("Clave de administrador:"); if (t !== null) { try { sessionStorage.setItem("tok", t); } catch (e) {} seen = false; load(); document.querySelector("[data-view=elec]").click(); } });
    load();
  });
})();
