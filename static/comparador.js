(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith("on") ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  let L = null, loaded = false, sel = new Set(["pp", "vox"]), elec = null;

  function bars() {
    const W = 760, rowH = 24, pad = 4, labW = 120, max = 210;
    const n = L.elecciones.length, g = L.grupos.filter(x => L.elecciones.some(e => (e.escanos[x.id] || 0) > 0));
    const H = g.length * (n * rowH + 14) + 30, sx = v => labW + v / max * (W - labW - 50);
    const ns = "http://www.w3.org/2000/svg", S = (t, a, txt) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
    const svg = S("svg", { viewBox: `0 0 ${W} ${H}`, class: "cmpsvg", role: "img", "aria-label": "Escaños por partido en cada elección" });
    const x176 = sx(176); // referencia: 176 no aplica a un solo partido, se dibuja como guía
    g.forEach((gr, gi) => {
      const y0 = 10 + gi * (n * rowH + 14);
      svg.append(S("text", { x: 0, y: y0 + n * rowH / 2 + 4, class: "cl" }, gr.nombre.replace(/ \(.*/, "").replace("Izquierda a la izq. del PSOE", "Izq. alternativa")));
      L.elecciones.forEach((e, i) => {
        const v = e.escanos[gr.id] || 0, y = y0 + i * rowH, last = i === n - 1;
        svg.append(S("rect", { x: labW, y: y + 2, width: Math.max(0, sx(v) - labW), height: rowH - 6, fill: gr.color, opacity: last ? 1 : .35 + .2 * i, rx: 3 }));
        svg.append(S("text", { x: sx(v) + 5, y: y + rowH - 8, class: "cv" }, `${v} · ${e.nombre.replace("Noviembre", "Nov").replace("Abril", "Abr")}`));
      }); });
    $("#cmp-bars").replaceChildren(svg);
    $("#cmp-leg").replaceChildren(...L.elecciones.map(e => el("span", { class: "cmpl" }, `${e.nombre}${e.participacion ? " · participación " + e.participacion + " %" : ""}`)));
  }
  function sim() {
    const box = $("#cmp-sim");
    const selE = el("select", { "aria-label": "Elección" }, ...L.elecciones.map(e => el("option", { value: e.id }, e.nombre)));
    selE.value = elec = L.elecciones[L.elecciones.length - 1].id;
    const out = el("div", { class: "cout" }), chips = el("div", { class: "chips" });
    const render = () => {
      const e = L.elecciones.find(x => x.id === elec);
      const sum = [...sel].reduce((s, id) => s + (e.escanos[id] || 0), 0);
      const pct = Math.min(100, sum / 350 * 100);
      out.replaceChildren(el("p", {}, el("b", {}, sum + " escaños"), ` de 350 · mayoría absoluta: 176 · ${sum >= 176 ? "✓ la alcanzan" : `faltan ${176 - sum}`}`),
        el("div", { class: "majbar", title: "Línea: 176" }, el("i", { style: `width:${pct}%;background:${sum >= 176 ? "#2e9b5a" : "#d9a000"}` }), el("u", {})),
        el("p", { class: "vs" }, "En la investidura basta mayoría simple en 2.ª votación (más síes que noes): el bloque puede no llegar a 176 y aun así gobernar si los demás no suman más en contra."));
      chips.replaceChildren(...L.grupos.filter(g => (e.escanos[g.id] || 0) > 0).map(g => el("button", { class: "chip" + (sel.has(g.id) ? " on" : ""), onclick: () => { sel.has(g.id) ? sel.delete(g.id) : sel.add(g.id); render(); } }, `${g.nombre.replace(/ \(.*/, "").replace("Izquierda a la izq. del PSOE", "Izq. alternativa")} ${e.escanos[g.id]}`)));
    };
    selE.addEventListener("input", () => { elec = selE.value; render(); });
    box.replaceChildren(el("h3", {}, "Simulador de mayorías"), el("p", { class: "vs" }, "Elige una elección y marca los grupos que sumarían."), selE, chips, out);
    render();
  }
  async function load() {
    if (loaded) return; loaded = true;
    try { L = await (await fetch("/api/legislaturas")).json(); } catch (e) { $("#cmp-aviso").textContent = "No se pudo cargar /api/legislaturas."; return; }
    $("#cmp-aviso").textContent = "⚠ " + L.aviso; bars(); sim();
  }
  window.addEventListener("view", e => { if (e.detail === "parl") load(); });
  const t = document.querySelector('.tab[data-view="parl"]'); if (t) t.addEventListener("click", load);
})();
