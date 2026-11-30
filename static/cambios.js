(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const fmt = d => d ? new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "";
  let C = null, loaded = false;

  function banner(tr) {
    const b = $("#funciones");
    if (!tr.gobierno_en_funciones) { b.hidden = true; return; }
    const next = tr.hitos.find(h => h.estado !== "hecho");
    b.replaceChildren(el("b", {}, "⚠ Gobierno en funciones"), " desde el " + fmt(tr.desde) + ". Los titulares del Ejecutivo que se muestran son los del Gobierno saliente hasta la toma de posesión del nuevo. ",
      next ? el("span", {}, "Siguiente hito: " + next.titulo + ".") : null);
    b.hidden = false;
  }
  const SEEN = "portal_seen";
  const seen = () => { try { return localStorage.getItem(SEEN); } catch (e) { return null; } };
  const markSeen = () => { try { localStorage.setItem(SEEN, new Date().toISOString().slice(0, 10)); } catch (e) {} };
  function badge(d) {
    const t = document.querySelector('.tab[data-view="cambios"]'); if (!t) return;
    const s0 = seen();
    if (!s0) { markSeen(); return; }  // primera visita: nada es "nuevo"
    const n = d.entries.filter(e => e.date > s0).length + d.transicion.hitos.filter(h => h.estado === "hecho" && h.fecha > s0).length;
    t.querySelector(".nbadge") && t.querySelector(".nbadge").remove();
    if (n) t.append(el("span", { class: "nbadge", title: `${n} novedades desde tu última visita (${fmt(s0)})` }, String(n)));
  }
  function list() {
    const q = norm($("#ch-q").value), n = $("#ch-n").value;
    const L = C.entries.filter(e => (!n || e.node === n) && (!q || norm(e.text + " " + e.nodo).includes(q)));
    $("#ch-sum").textContent = `${L.length} de ${C.entries.length} cambios · última revisión: ${fmt(C.last_review)}${C.note ? " · " + C.note : ""}`;
    $("#ch-list").replaceChildren(...L.map(e => el("li", { class: seen() && e.date > seen() ? "nuevo" : "" }, el("time", {}, fmt(e.date)), el("b", {}, e.nodo), el("span", {}, e.text))));
  }
  async function load() {
    if (loaded) return; loaded = true;
    try { C = await (await fetch("/api/cambios")).json(); } catch (e) { $("#tr-nota").textContent = "No se pudo cargar /api/cambios."; return; }
    const tr = C.transicion;
    $("#tr-nota").textContent = tr.nota;
    $("#tr-line").replaceChildren(...tr.hitos.map(h => el("li", { class: h.estado === "hecho" ? "ok" : "" },
      el("i", {}, h.estado === "hecho" ? "✓" : "○"), el("div", {}, el("b", {}, h.titulo), el("small", {}, [h.fecha ? fmt(h.fecha) : "fecha por confirmar", h.detalle].filter(Boolean).join(" · "))))));
    const nodes = [...new Map(C.entries.map(e => [e.node, e.nodo])).entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
    $("#ch-n").replaceChildren(el("option", { value: "" }, "Todos los cargos"), ...nodes.map(([id, nm]) => el("option", { value: id }, nm)));
    $("#ch-q").addEventListener("input", list); $("#ch-n").addEventListener("input", list);
    list();
    markSeen(); const nb = document.querySelector(".nbadge"); if (nb) nb.remove();
  }
  // el aviso debe verse desde el inicio, aunque no se abra la pestaña
  fetch("/api/cambios").then(r => r.json()).then(d => { C = d; banner(d.transicion); badge(d); }).catch(() => {});
  window.addEventListener("view", e => { if (e.detail === "cambios") load(); });
  const t = document.querySelector('.tab[data-view="cambios"]'); if (t) t.addEventListener("click", load);
})();
