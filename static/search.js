(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith("on") ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`´]/g, "");
  let IDX = null, loading = null;
  const tab = v => { const t = document.querySelector(`.tab[data-view="${v}"]`); if (t) t.click(); };
  const setq = (sel, v) => { const i = $(sel); if (i) { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); } };
  const jget = u => fetch(u).then(r => r.json()).catch(() => null);

  async function build() {
    if (IDX) return IDX;
    if (loading) return loading;
    loading = (async () => {
      const [dip, w, h, ex, dk] = await Promise.all([jget("/api/diputados"), jget("/api/world"), jget("/api/historia"), jget("/api/extra"), jget("/api/datos")]);
      const P = window.Portal, X = [];
      if (P) P.state.nodes.forEach(n => X.push({ k: "Institución", t: n.name, s: (n.holders || []).map(h => h.name).filter(Boolean).join(", "), q: n.name + " " + (n.holders || []).map(h => h.name).join(" ") + " " + (n.summary || ""), go: () => { tab("inst"); P.openNode(n.id); } }));
      if (dip) dip.diputados.forEach(d => X.push({ k: "Diputado/a", t: d.nombre, s: `${d.grupo.toUpperCase()} · ${d.circ}`, q: d.nombre + " " + d.circ + " " + d.grupo + " " + d.marca, go: () => { tab("parl"); setq("#dip-q", d.nombre); document.querySelector("#dip-t").scrollIntoView({ behavior: "smooth" }); } }));
      if (w) w.paises.forEach(c => X.push({ k: "País", t: c.nombre, s: `${c.capital} · ${c.jefe_estado.split(" (")[0]}`, q: [c.nombre, c.capital, c.jefe_estado, c.gobierno].join(" "), go: () => { tab("world"); setq("#w-q", c.nombre); } }));
      if (h) { h.conceptos.forEach(c => X.push({ k: "Concepto", t: c.nombre, s: c.grupo, q: c.nombre + " " + c.texto, go: () => { tab("historia"); document.querySelector('[data-hs="glos"]').click(); setq("#g-q", c.nombre); } }));
        h.eventos.forEach(e => X.push({ k: "Historia", t: `${e.anio} · ${e.titulo}`, s: e.fecha, q: e.titulo + " " + e.texto + " " + e.anio, go: () => { tab("historia"); document.querySelector('[data-hs="cron"]').click(); setq("#h-q", e.titulo); } })); }
      if (ex) { ex.partidos.forEach(p => X.push({ k: "Partido", t: `${p.siglas} · ${p.nombre}`, s: p.ideologia || "", q: p.siglas + " " + p.nombre + " " + (p.lider || ""), go: () => { tab("parl"); document.querySelector("#parties").scrollIntoView({ behavior: "smooth" }); } }));
        Object.entries(ex.autonomias || {}).forEach(([id, a]) => X.push({ k: "Autonomía", t: a.nombre || id, s: `${a.capital} · ${a.partido}`, q: (a.nombre || id) + " " + a.capital + " " + a.partido, go: () => { tab("auto"); P && P.openNode(id); } })); }
      if (dk) { dk.autonomicas.forEach(a => X.push({ k: "Autonómicas", t: `${a.nombre} · ${a.fecha.slice(0, 4)}`, s: a.partidos.slice(0, 3).map(p => p.n + " " + p.e).join(", "), q: a.nombre + " " + a.nota + " autonomicas", go: () => { tab("datos"); } }));
        dk.calendario.forEach(c => X.push({ k: "Calendario", t: c.t.slice(0, 80), s: c.fecha, q: c.t + " investidura calendario", go: () => tab("datos") }));
        dk.estado_cifras.concat(dk.economia.cifras).forEach(c => X.push({ k: "Dato", t: `${c.k}: ${c.v}`, s: c.n, q: c.k + " " + c.n, go: () => tab("datos") })); }
      IDX = X; return X;
    })();
    return loading;
  }
  function open() {
    const d = $("#s-dlg"), inp = $("#s-q"), res = $("#s-res");
    d.showModal(); inp.value = ""; inp.focus(); res.replaceChildren(el("p", { class: "vs" }, "Escribe para buscar en todo el portal…"));
    build();
  }
  async function run() {
    const q = norm($("#s-q").value.trim()), res = $("#s-res");
    if (q.length < 2) { res.replaceChildren(el("p", { class: "vs" }, "Escribe al menos 2 letras.")); return; }
    const X = await build(), terms = q.split(/\s+/);
    const hits = X.filter(x => { const n = norm(x.q + " " + x.t); return terms.every(t => n.includes(t)); })
      .sort((a, b) => (norm(b.t).startsWith(q) - norm(a.t).startsWith(q)) || (norm(b.t).includes(q) - norm(a.t).includes(q))).slice(0, 40);
    res.replaceChildren(...(hits.length ? hits.map(x => el("button", { class: "sres", onclick: () => { $("#s-dlg").close(); x.go(); } }, el("span", { class: "wtag" }, x.k), el("b", {}, x.t), el("small", {}, x.s))) : [el("p", { class: "vs" }, "Sin resultados.")]));
  }
  const dlg = el("dialog", { id: "s-dlg", class: "wdlg" },
    el("div", { class: "wtitle" }, el("b", {}, "Buscar en todo el portal"), el("button", { class: "chip", onclick: () => $("#s-dlg").close() }, "Cerrar ✕")),
    el("div", { class: "win" }, el("input", { id: "s-q", type: "search", class: "wq", placeholder: "Diputado, cargo, país, partido, concepto, año…", "aria-label": "Buscar" }), el("div", { id: "s-res", class: "sresl" })));
  document.body.append(dlg);
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("keydown", e => { if (e.key === "Escape") dlg.close(); });
  $("#s-q").addEventListener("input", run);
  const tools = document.querySelector("#btn-theme") && document.querySelector("#btn-theme").parentNode;
  if (tools) {
    tools.prepend(el("button", { class: "chip", id: "btn-search", title: "Buscar en todo el portal ( / )", onclick: open }, "⌕ Buscar"));
    tools.prepend(el("button", { class: "chip", id: "btn-print", title: "Imprimir o guardar la vista actual como PDF", onclick: () => window.print() }, "⎙ Imprimir"));
  }
  document.addEventListener("keydown", e => {
    if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "") && !dlg.open) { e.preventDefault(); open(); }
  });
})();
