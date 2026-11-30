(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith("on") ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`´]/g, "");
  let H = null, loaded = false, era = "", gq = "", gg = "";
  const C = id => H.conceptos.find(c => c.id === id);

  function concept(id) {
    const c = C(id); if (!c) return;
    const d = $("#h-dlg");
    d.replaceChildren(el("div", { class: "wtitle" }, el("b", {}, c.nombre), el("button", { class: "chip", onclick: () => d.close() }, "Cerrar ✕")),
      el("div", { class: "win" }, el("small", {}, c.grupo), el("p", {}, c.texto),
        c.calc ? el("button", { class: "chip", onclick: () => { d.close(); showGlos(); $("#dhondt").scrollIntoView({ behavior: "smooth" }); } }, "Abrir calculadora D'Hondt") : null));
    d.showModal();
  }
  function line() {
    const q = norm($("#h-q").value);
    const rows = H.eventos.filter(e => (!era || e.era === era) && (!q || norm(e.titulo + " " + e.texto + " " + e.anio).includes(q)));
    const out = [];
    H.eras.forEach(er => {
      const L = rows.filter(e => e.era === er.id); if (!L.length) return;
      out.push(el("h3", { class: "heraname" }, er.nombre));
      L.forEach(e => out.push(el("article", { class: "hev" }, el("div", { class: "hy" }, String(e.anio), el("small", {}, e.fecha)),
        el("div", {}, el("b", {}, e.titulo), el("p", {}, e.texto),
          e.conceptos.length ? el("div", { class: "wtags" }, ...e.conceptos.map(id => el("button", { class: "wtag", onclick: () => concept(id), title: "Ver explicación" }, "ⓘ " + (C(id) || {}).nombre))) : null))));
    });
    $("#h-line").replaceChildren(...(out.length ? out : [el("p", { class: "vs" }, "Sin resultados.")]));
  }
  function glos() {
    const q = norm(gq);
    const L = H.conceptos.filter(c => (!gg || c.grupo === gg) && (!q || norm(c.nombre + " " + c.texto).includes(q)));
    $("#g-grid").replaceChildren(...(L.length ? L.map(c => el("article", { class: "gcard", id: "g-" + c.id }, el("small", {}, c.grupo), el("b", {}, c.nombre), el("p", {}, c.texto))) : [el("p", { class: "vs" }, "Sin resultados.")]));
  }
  // ---- calculadora D'Hondt
  function calc() {
    const box = $("#dhondt");
    const rows = [["Partido A", 340000], ["Partido B", 280000], ["Partido C", 160000], ["Partido D", 60000], ["Partido E", 15000]];
    const seats = el("input", { type: "number", min: "1", max: "350", value: "7", "aria-label": "Escaños" });
    const meth = el("select", { "aria-label": "Método" }, el("option", { value: "dhondt" }, "D'Hondt"), el("option", { value: "sainte" }, "Sainte-Laguë"), el("option", { value: "hare" }, "Resto mayor (Hare)"));
    const thr = el("input", { type: "number", min: "0", max: "20", step: "0.5", value: "3", "aria-label": "Umbral %" });
    const blank = el("input", { type: "number", min: "0", value: "0", "aria-label": "Votos en blanco" });
    const tb = el("tbody");
    const addRow = (n, v) => { const tr = el("tr", {}, el("td", {}, el("input", { value: n, "aria-label": "Nombre" })), el("td", {}, el("input", { type: "number", min: "0", value: String(v), "aria-label": "Votos" })), el("td", { class: "s" }, ""), el("td", { class: "m" }, ""));
      tr.querySelectorAll("input").forEach(i => i.addEventListener("input", run)); tb.append(tr); };
    rows.forEach(r => addRow(...r));
    const out = el("div", { class: "cout" });
    function run() {
      const S = Math.max(1, parseInt(seats.value) || 1), B = parseInt(blank.value) || 0;
      const L = [...tb.rows].map(tr => ({ tr, n: tr.querySelector("input").value || "—", v: parseInt(tr.querySelectorAll("input")[1].value) || 0 }));
      const tot = L.reduce((s, x) => s + x.v, 0) + B, lim = tot * (parseFloat(thr.value) || 0) / 100, M = meth.value;
      L.forEach(x => { x.ok = x.v >= lim && x.v > 0; x.s = 0; });
      let q = [], cut = 0;
      if (M === "hare") {
        const okL = L.filter(x => x.ok), vt = okL.reduce((s, x) => s + x.v, 0), quota = vt / S;
        okL.forEach(x => { x.s = Math.floor(x.v / quota); x.r = x.v / quota - x.s; });
        let left = S - okL.reduce((s, x) => s + x.s, 0);
        [...okL].sort((a, b) => b.r - a.r).slice(0, left).forEach(x => x.s++);
        cut = quota;
      } else {
        L.filter(x => x.ok).forEach(x => { for (let d = 1; d <= S; d++) q.push({ x, d, val: x.v / (M === "sainte" ? 2 * d - 1 : d) }); });
        q.sort((a, b) => b.val - a.val).slice(0, S).forEach(e => e.x.s++);
        cut = q[S - 1] ? q[S - 1].val : 0;
      }
      L.forEach(x => { x.tr.querySelector(".s").textContent = x.s; x.tr.querySelector(".m").textContent = x.ok ? (tot ? (100 * x.v / tot).toFixed(1) + " %" : "") : (tot ? (100 * x.v / tot).toFixed(1) + " % (bajo el umbral: excluido)" : ""); });
      const ok = L.filter(x => x.ok);
      const head = el("p", { class: "vs" }, `Votos válidos (con blancos): ${tot.toLocaleString("es-ES")} · umbral: ${Math.ceil(lim).toLocaleString("es-ES")} · ` + (M === "hare" ? `cuota (votos/escaños): ${Math.round(cut).toLocaleString("es-ES")}` : `último cociente que obtiene escaño: ${Math.round(cut).toLocaleString("es-ES")}`));
      if (M === "hare") { out.replaceChildren(head, el("p", { class: "vs" }, "Se asigna un escaño por cada cuota completa y los restantes a los mayores restos. Favorece más a los partidos pequeños que D'Hondt.")); return; }
      const Sl = Math.min(S, 40);
      out.replaceChildren(head,
        el("table", { class: "dq" }, el("thead", {}, el("tr", {}, el("th", {}, "Divisor"), ...ok.map(x => el("th", {}, x.n)))),
          el("tbody", {}, ...Array.from({ length: Sl }, (_, i) => { const dv = M === "sainte" ? 2 * i + 1 : i + 1; return el("tr", {}, el("td", {}, "÷ " + dv), ...ok.map(x => { const v = x.v / dv, win = q.slice(0, S).some(e => e.x === x && e.d === i + 1); return el("td", { class: win ? "w" : "" }, Math.round(v).toLocaleString("es-ES")); })); }))));
    }
    box.replaceChildren(el("h3", {}, "Calculadora y simulador de reparto de escaños"),
      el("p", { class: "vs" }, "Cambia los votos, los escaños, el método o el umbral para ver cómo varía el reparto. Se resaltan los cocientes que consiguen escaño. En España se usa D'Hondt con umbral del 3 % de los votos válidos (incluidos blancos)."),
      el("div", { class: "dipbar" }, el("label", {}, "Método ", meth), el("label", {}, "Umbral % ", thr), el("label", {}, "Escaños ", seats), el("label", {}, "Votos en blanco ", blank), el("button", { class: "chip", onclick: () => { addRow("Partido " + (tb.rows.length + 1), 10000); run(); } }, "+ Añadir partido")),
      el("table", { class: "dt" }, el("thead", {}, el("tr", {}, ...["Lista", "Votos", "Escaños", "% votos"].map(x => el("th", {}, x)))), tb), out);
    seats.addEventListener("input", run); meth.addEventListener("input", run); thr.addEventListener("input", run); blank.addEventListener("input", run); run();
  }
  function showGlos(on = true) {
    $("#h-cron").hidden = on; $("#h-glos").hidden = !on;
    document.querySelectorAll("[data-hs]").forEach(b => b.classList.toggle("on", (b.dataset.hs === "glos") === on));
  }
  async function load() {
    if (loaded) return; loaded = true;
    try { H = await (await fetch("/api/historia")).json(); } catch (e) { $("#h-aviso").textContent = "No se pudo cargar /api/historia."; return; }
    $("#h-aviso").textContent = "⚠ " + H.aviso;
    const mk = (box, id, label, cur, set, rer) => el("button", { class: "chip" + (cur === id ? " on" : ""), "data-f": id, onclick: () => { set(id); document.querySelectorAll(`#${box} .chip`).forEach(b => b.classList.toggle("on", b.dataset.f === id)); rer(); } }, label);
    $("#h-eras").replaceChildren(mk("h-eras", "", "Todas", era, v => era = v, line), ...H.eras.map(e => mk("h-eras", e.id, e.nombre.replace(/ \(.*/, ""), era, v => era = v, line)));
    const grs = [...new Set(H.conceptos.map(c => c.grupo))];
    $("#g-groups").replaceChildren(mk("g-groups", "", "Todos", gg, v => gg = v, glos), ...grs.map(g => mk("g-groups", g, g, gg, v => gg = v, glos)));
    $("#h-q").addEventListener("input", line); $("#g-q").addEventListener("input", e => { gq = e.target.value; glos(); });
    document.querySelectorAll("[data-hs]").forEach(b => b.addEventListener("click", () => showGlos(b.dataset.hs === "glos")));
    $("#h-dlg").addEventListener("click", e => { if (e.target.id === "h-dlg") e.target.close(); });
    $("#h-pres-aviso").textContent = H.presidentes_aviso || "";
    $("#h-pres").replaceChildren(...(H.presidentes || []).map(p => el("article", { class: "gcard" }, el("small", {}, `${p.desde} – ${p.hasta} · ${p.partido}`), el("b", {}, p.nombre), el("p", {}, p.nota))));
    line(); glos(); calc();
  }
  window.addEventListener("view", e => { if (e.detail === "historia") load(); });
  const t = document.querySelector('.tab[data-view="historia"]'); if (t) t.addEventListener("click", load);
})();
