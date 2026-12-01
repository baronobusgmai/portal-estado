(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  const fmt = d => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  const src = a => a.map(([n, u], i) => [i ? " · " : "Fuentes: ", el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, n)]).flat();
  let loaded = false;
  async function load() {
    if (loaded) return; loaded = true;
    let D; try { D = await (await fetch("/api/datos")).json(); } catch (e) { $("#dk-aviso").textContent = "No se pudo cargar /api/datos."; return; }
    $("#dk-aviso").textContent = "⚠ " + D.aviso;
    const hoy = new Date().toISOString().slice(0, 10);
    $("#dk-cal").replaceChildren(...D.calendario.map(c => {
      const dias = Math.round((new Date(c.fecha + "T12:00:00") - new Date(hoy + "T12:00:00")) / 864e5);
      const cuando = c.aprox ? "enero de 2027" : fmt(c.fecha) + (c.hasta ? " – " + fmt(c.hasta) : "");
      return el("li", { class: dias < 0 ? "ok" : "" }, el("i", {}, dias < 0 ? "✓" : "○"),
        el("div", {}, el("b", {}, c.t), el("small", {}, `${cuando} · ${c.estado}${!c.aprox && dias >= 0 ? " · en " + dias + " días" : ""}`)));
    }));
    $("#dk-calsrc").replaceChildren(...src(D.calendario_fuentes));
    $("#dk-aut").replaceChildren(...D.autonomicas.map(a => {
      const bar = el("div", { class: "rbar", role: "img", "aria-label": `Reparto de ${a.total} escaños en ${a.nombre}` },
        ...a.partidos.map(p => el("span", { style: `flex:${p.e};background:${p.c}`, title: `${p.n}: ${p.e}` }, p.e >= 5 ? String(p.e) : "")));
      const maj = el("u", { style: `left:${a.mayoria / a.total * 100}%`, title: `Mayoría absoluta: ${a.mayoria}` });
      return el("article", { class: "gcard" }, el("small", {}, fmt(a.fecha) + (a.participacion ? ` · participación ${a.participacion} %` : "")), el("b", {}, `${a.nombre} · ${a.total} escaños`),
        el("div", { class: "rwrap" }, bar, maj), el("div", { class: "rleg" }, ...a.partidos.map(p => el("span", {}, el("i", { style: `background:${p.c}` }), `${p.n} ${p.e}`))),
        el("p", {}, a.nota), el("p", { class: "vs" }, ...src(a.fuentes)));
    }));
    $("#dk-etit").textContent = D.economia.titulo; $("#dk-eav").textContent = "⚠ " + D.economia.aviso;
    const stat = x => el("div", { class: "stat" }, el("small", {}, x.k), el("b", {}, x.v), el("span", {}, x.n));
    $("#dk-eco").replaceChildren(...D.economia.cifras.map(stat)); $("#dk-esrc").replaceChildren(...src(D.economia.fuentes));
    $("#dk-est").replaceChildren(...D.estado_cifras.map(stat));
  }
  window.addEventListener("view", e => { if (e.detail === "datos") load(); });
  const t = document.querySelector('.tab[data-view="datos"]'); if (t) t.addEventListener("click", load);
})();
