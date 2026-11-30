(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith("on") ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k.filter(c => c != null)); return e; };
  const norm = s => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let W = null, filter = "todos", q = "", loaded = false;

  const flag = c => {
    const img = el("img", { class: "wflag", alt: "", loading: "lazy", src: `https://flagcdn.com/w80/${c.id}.png` });
    img.addEventListener("error", () => img.replaceWith(el("span", { class: "wflag wiso" }, c.id.toUpperCase())));
    return img;
  };
  const tags = c => el("div", { class: "wtags" }, ...c.orgs.map(o => el("span", { class: "wtag" }, o)));

  function matrix() {
    const orgs = Object.keys(W.orgs);
    const t = el("table", { class: "wm" });
    t.append(el("thead", {}, el("tr", {}, el("th", {}, "País"), ...orgs.map(o => el("th", { title: W.orgs[o] }, o)))));
    t.append(el("tbody", {}, ...W.paises.filter(visible).map(c =>
      el("tr", { onclick: () => detail(c) }, el("td", {}, c.nombre), ...orgs.map(o => el("td", { class: c.orgs.includes(o) ? "y" : "" }, c.orgs.includes(o) ? "●" : ""))))));
    $("#w-matrix").replaceChildren(el("details", {}, el("summary", {}, "Matriz países × organizaciones"), t));
  }
  const visible = c => (filter === "todos" || c.orgs.includes(filter) || c.region.includes(filter)) &&
    (!q || norm([c.nombre, c.capital, c.jefe_estado, c.gobierno].join(" ")).includes(norm(q)));

  function grid() {
    const list = W.paises.filter(visible);
    $("#w-grid").replaceChildren(...(list.length ? list.map(c =>
      el("button", { class: "wcard", onclick: () => detail(c) },
        flag(c), el("div", { class: "wb" },
          el("b", {}, c.nombre), el("small", {}, c.capital + " · " + c.region),
          el("span", {}, c.jefe_estado.split(" (")[0]), tags(c),
          c.verificar ? el("em", { class: "wver" }, "⚠ verificar") : null))) : [el("p", { class: "vs" }, "Sin resultados.")]));
    matrix();
  }

  function detail(c) {
    const d = $("#w-dlg");
    const row = (k, v) => el("tr", {}, el("th", {}, k), el("td", {}, v));
    d.replaceChildren(
      el("div", { class: "wtitle" }, el("b", {}, c.nombre), el("button", { class: "chip", onclick: () => d.close() }, "Cerrar ✕")),
      el("div", { class: "win" }, flag(c), el("table", { class: "wt" }, el("tbody", {},
        row("Capital", c.capital), row("Región", c.region), row("Sistema", c.sistema),
        row("Jefe de Estado", c.jefe_estado), row("Gobierno", c.gobierno),
        row("Población", "≈ " + c.poblacion_m + " M"), row("Organizaciones", c.orgs.join(", ") || "—"), row("Verificado", c.verificado === "pendiente" ? "⚠ pendiente de verificar" : (c.verificado || "—")))),
        c.verificar ? el("p", { class: "wver" }, "⚠ " + c.verificar) : null,
        el("p", { class: "wl" },
          c.web.startsWith("http") ? el("a", { href: c.web, target: "_blank", rel: "noopener noreferrer" }, "Web oficial ↗") : el("a", { href: c.web }, "Ver en este portal →"),
          el("a", { href: c.wiki, target: "_blank", rel: "noopener noreferrer" }, "Wikipedia ↗"))));
    d.showModal();
  }

  async function load() {
    if (loaded) return; loaded = true;
    try {
      W = await (await fetch("/api/world")).json();
    } catch (e) { $("#w-note").textContent = "No se pudo cargar /api/world."; return; }
    $("#w-note").textContent = W.nota;
    const regs = ["América", "Europa", "Asia", "África", "Oceanía"];
    const mk = (id, label, title) => el("button", { class: "chip" + (id === filter ? " on" : ""), title: title || "", "data-f": id, onclick: ev => {
      filter = id; document.querySelectorAll("#w-chips .chip").forEach(b => b.classList.toggle("on", b.dataset.f === id)); grid(); } }, label);
    $("#w-chips").replaceChildren(mk("todos", "Todos"), ...Object.keys(W.orgs).map(o => mk(o, o, W.orgs[o])), ...regs.map(r => mk(r, r)));
    $("#w-q").addEventListener("input", e => { q = e.target.value; grid(); });
    $("#w-dlg").addEventListener("click", e => { if (e.target.id === "w-dlg") e.target.close(); });
    grid();
  }
  window.addEventListener("view", e => { if (e.detail === "world") load(); });
  const t = document.querySelector('.tab[data-view="world"]');
  if (t) t.addEventListener("click", load);
})();
