(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith("on") ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const eur = n => (n || 0).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  const G = { pp: "PP", psoe: "PSOE", vox: "Vox", fa: "Frente Amplio", erc: "ERC", junts: "Junts", bildu: "EH Bildu", pnv: "PNV", bng: "BNG", cca: "CCa", adelante: "Adelante Andalucía", upn: "UPN" };
  const gname = g => G[g] || g;
  let D = null, loaded = false;
  const sueldo = d => { const h = d.historial[d.historial.length - 1]; return (h.asignacion || 0) + (h.indemnizacion || 0) + (h.complemento || 0); };

  const list = () => {
    const q = norm($("#dip-q").value), g = $("#dip-g").value, c = $("#dip-c").value, e = $("#dip-e").value;
    return D.diputados.filter(d => (!g || d.grupo === g) && (!c || d.circ === c) && (!e || d.estado === e) &&
      (!q || norm(d.nombre + " " + d.circ + " " + d.marca + " " + gname(d.grupo)).includes(q)));
  };
  function render() {
    const L = list();
    const th = (...c) => el("tr", {}, ...c.map(x => el("th", {}, x)));
    $("#dip-t").replaceChildren(el("thead", {}, th("Diputado/a", "Grupo", "Circunscripción", "Sueldo bruto/mes", "Cambios")),
      el("tbody", {}, ...L.map(d => el("tr", { onclick: () => detail(d), class: d.estado === "baja" ? "baja" : "" },
        el("td", {}, d.nombre, d.cargo ? el("small", {}, " · " + d.cargo) : null, d.nota ? el("em", { class: "wver" }, " ⚠") : null),
        el("td", {}, gname(d.grupo), d.marca ? el("small", {}, " (" + d.marca + ")") : null),
        el("td", {}, d.circ), el("td", { class: "n" }, eur(sueldo(d))), el("td", { class: "n" }, String(d.historial.length - 1))))));
    const act = L.filter(d => d.estado === "activo");
    $("#dip-sum").textContent = `${L.length} de ${D.diputados.length} · coste bruto mensual de los activos mostrados: ${eur(act.reduce((s, d) => s + sueldo(d), 0))} (asignación + indemnización + complementos).`;
  }
  function detail(d) {
    const dlg = $("#dip-dlg");
    const rows = d.historial.map(h => el("tr", {}, el("td", {}, h.fecha), el("td", {}, h.tipo), el("td", {}, h.detalle), el("td", { class: "n" }, eur((h.asignacion || 0) + (h.indemnizacion || 0) + (h.complemento || 0)))));
    dlg.replaceChildren(
      el("div", { class: "wtitle" }, el("b", {}, d.nombre), el("button", { class: "chip", onclick: () => dlg.close() }, "Cerrar ✕")),
      el("div", { class: "win" },
        el("p", {}, `${gname(d.grupo)}${d.marca ? " (" + d.marca + ")" : ""} · ${d.circ} · ${d.estado}${d.cargo ? " · " + d.cargo : ""}`),
        d.nota ? el("p", { class: "wver" }, "⚠ " + d.nota) : null,
        el("table", { class: "wt" }, el("thead", {}, el("tr", {}, ...["Fecha", "Tipo", "Detalle", "Total/mes"].map(x => el("th", {}, x)))), el("tbody", {}, ...rows)),
        el("p", { class: "vs" }, "Importes brutos mensuales. Fuente: congreso.es (2026). Añade cambios con: python3 app.py dip …")));
    dlg.showModal();
  }
  function csv() {
    const rows = [["id", "nombre", "grupo", "marca", "circunscripcion", "estado", "cargo", "sueldo_bruto_mes", "n_cambios"]];
    list().forEach(d => rows.push([d.id, d.nombre, gname(d.grupo), d.marca, d.circ, d.estado, d.cargo, sueldo(d).toFixed(2), d.historial.length - 1]));
    const b = new Blob(["﻿" + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\n")], { type: "text/csv;charset=utf-8" });
    const a = el("a", { href: URL.createObjectURL(b), download: "diputados.csv" }); document.body.append(a); a.click(); a.remove();
  }
  async function load() {
    if (loaded) return; loaded = true;
    try { D = await (await fetch("/api/diputados")).json(); } catch (e) { $("#dip-aviso").textContent = "No se pudo cargar /api/diputados."; return; }
    $("#dip-aviso").textContent = "⚠ " + D.meta.aviso;
    const opt = (v, t) => el("option", { value: v }, t);
    $("#dip-g").replaceChildren(opt("", "Todos los grupos"), ...[...new Set(D.diputados.map(d => d.grupo))].map(g => opt(g, gname(g))));
    $("#dip-c").replaceChildren(opt("", "Todas las circunscripciones"), ...[...new Set(D.diputados.map(d => d.circ))].sort((a, b) => a.localeCompare(b, "es")).map(c => opt(c, c)));
    ["#dip-q", "#dip-g", "#dip-c", "#dip-e"].forEach(s => $(s).addEventListener("input", render));
    $("#dip-csv").addEventListener("click", csv);
    $("#dip-dlg").addEventListener("click", e => { if (e.target.id === "dip-dlg") e.target.close(); });
    render();
  }
  window.addEventListener("view", e => { if (e.detail === "parl") load(); });
  const t = document.querySelector('.tab[data-view="parl"]'); if (t) t.addEventListener("click", load);
})();
