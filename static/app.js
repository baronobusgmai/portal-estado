(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat(Infinity).forEach(c => c != null && n.append(c.nodeType ? c : document.createTextNode(c)));
    return n;
  };
  const norm = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const STATUS = { en_funciones: "en funciones", vacante: "vacante" };

  const state = { nodes: [], byId: {}, branches: {}, q: "", filter: "all", open: new Set(), allOpen: false, sel: null };

  const hay = n => norm([n.name, n.summary, ...n.holders.flatMap(h => [h.role, h.name])].join(" "));
  const highlight = (text, q) => {
    if (!q || !text) return text;
    const i = norm(text).indexOf(q);
    if (i < 0) return text;
    return [text.slice(0, i), el("mark", {}, text.slice(i, i + q.length)), text.slice(i + q.length)];
  };
  const fmtDate = d => {
    if (!d) return "";
    const [y, m, day] = d.split("-");
    const M = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
    return [day && +day, m && M[+m - 1], y].filter(Boolean).join(" ");
  };

  async function load() {
    const r = await fetch("/api/nodes");
    const d = await r.json();
    state.nodes = d.nodes; state.branchList = d.branches; state.branches = Object.fromEntries(d.branches.map(b => [b.id, b]));
    state.byId = Object.fromEntries(d.nodes.map(n => [n.id, n]));
    render();
    route();
  }

  // ---- visibilidad según búsqueda / filtro
  function visibleSet() {
    const q = norm(state.q.trim());
    const ok = n => (!q || hay(n).includes(q)) && (state.filter !== "attention" || n.attention);
    const vis = new Set();
    const direct = state.nodes.filter(ok);
    direct.forEach(n => { let c = n; while (c) { vis.add(c.id); c = state.byId[c.parent]; } });
    return { vis, q, direct: new Set(direct.map(n => n.id)) };
  }

  function render() {
    const { vis, q } = visibleSet();
    const filtering = q || state.filter !== "all";
    // Corona
    const corona = state.byId.corona;
    const crown = $("#crown"); crown.replaceChildren(
      el("small", {}, "LA CORONA"), el("div", { class: "n" }, corona.holders[0].name),
      el("div", { class: "r" }, "Rey de España · Jefe del Estado · Mando Supremo de las Fuerzas Armadas"));
    crown.onclick = () => openNode("corona");
    $("#n-att").textContent = state.nodes.filter(n => n.attention).length || "";

    // Paneles por rama (nodos cuyo padre es la Corona, agrupados por rama)
    const grid = $("#grid"); grid.replaceChildren();
    for (const b of state.branchList) {
      const bid = b.id;
      if (bid === "corona") continue;
      const roots = state.nodes.filter(n => n.branch === bid && n.parent === "corona" && vis.has(n.id));
      if (!roots.length) continue;
      let head, list = roots;
      if (roots.length === 1) {            // rama con una sola raíz: la cabecera abre la raíz
        const r = roots[0], p = r.holders[0];
        head = [el("h2", { class: "link", onclick: () => openNode(r.id), tabindex: 0,
                  onkeydown: e => e.key === "Enter" && openNode(r.id) }, b.label),
                p ? el("p", { class: "lead" }, p.name ? [el("b", {}, highlight(p.name, q)), " · ", p.role] : [p.role, ": vacante"]) : null];
        list = state.nodes.filter(c => c.parent === r.id && vis.has(c.id) && c.branch === bid);
        if (!list.length) list = [];
      } else head = el("h2", {}, b.label);
      const tree = list.length ? el("ul", { class: "tree" }, list.map(r => item(r, vis, q, filtering))) : null;
      grid.append(el("section", { class: "panel", style: `--c:${b.color}` }, head, tree));
    }
    $("#empty").hidden = grid.children.length > 0;
  }

  function item(n, vis, q, filtering) {
    const kids = state.nodes.filter(c => c.parent === n.id && vis.has(c.id) && c.branch === n.branch);
    const open = state.allOpen || filtering || state.open.has(n.id);
    const primary = n.holders[0];
    const who = primary ? el("span", { class: "who" },
      primary.name ? [el("b", {}, highlight(primary.name, q)), " · ", primary.role] : [primary.role, ": vacante"],
      n.holders.length > 1 ? ` (+${n.holders.length - 1})` : "") : null;
    const badge = n.attention ? el("span", { class: "badge" }, n.holders.some(h => h.status === "vacante") ? "vacante" : "en funciones") : null;
    const tog = el("button", { class: "tog" + (kids.length ? (open ? " open" : "") : " none"), "aria-label": "Desplegar", "aria-expanded": open,
      onclick: e => { e.stopPropagation(); state.open.has(n.id) ? state.open.delete(n.id) : state.open.add(n.id); render(); } }, "▶");
    const row = el("button", { class: "row" + (state.sel === n.id ? " sel" : ""), onclick: () => openNode(n.id) },
      el("span", { class: "nm" }, highlight(n.name, q), badge), who);
    const li = el("li", {}, el("div", { class: "item" }, tog, row));
    if (kids.length) {
      const ul = el("ul", { class: "tree kids" }, kids.map(k => item(k, vis, q, filtering)));
      ul.hidden = !open; li.append(ul);
    }
    return li;
  }

  // ---- ficha de detalle
  function openNode(id, push = true) {
    const n = state.byId[id]; if (!n) return;
    state.sel = id;
    const b = state.branches[n.branch];
    const d = $("#drawer"); d.style.setProperty("--c", b.color);
    const holders = n.holders.map(h => el("div", { class: "holder" + (h.status !== "titular" ? " att" : "") },
      el("div", { class: "role" }, h.role + (STATUS[h.status] ? ` · ${STATUS[h.status]}` : "")),
      el("div", { class: "name" }, h.name || "Cargo vacante"),
      (h.since || h.note) ? el("div", { class: "meta" }, [h.since ? `Desde ${fmtDate(h.since)}` : "", h.note].filter(Boolean).join(" · ")) : null,
      ...(h.history || []).map(x => el("div", { class: "hist" }, `Antes: ${x.name}`, (x.since || x.until) ? ` (${fmtDate(x.since) || "…"} – ${fmtDate(x.until) || "…"})` : "", x.note ? ` · ${x.note}` : ""))));
    const kids = n.children.map(c => state.byId[c]).filter(Boolean);
    d.replaceChildren(el("div", { class: "in" },
      el("button", { class: "x", "aria-label": "Cerrar", onclick: closeDrawer }, "×"),
      n.path.length ? el("p", { class: "crumbs" }, n.path.map((p, i) => [i ? " › " : "", el("a", { onclick: () => openNode(p.id) }, p.name)])) : null,
      el("span", { class: "tag" }, b.label), el("h2", {}, n.name),
      n.summary ? el("p", { class: "sum" }, n.summary) : null,
      holders.length ? [el("h3", {}, "Titulares"), holders] : null,
      n.links.length ? [el("h3", {}, "Enlaces oficiales"), el("div", { class: "links" },
        n.links.map(l => el("a", { href: l.url, target: "_blank", rel: "noopener noreferrer" }, l.label, el("span", {}, new URL(l.url).hostname.replace(/^www\./, "")))))] : null,
      kids.length ? [el("h3", {}, `Dependen de esta institución (${kids.length})`), el("div", { class: "subs" },
        kids.map(k => el("button", { onclick: () => openNode(k.id) }, k.name, k.holders[0] && k.holders[0].name ? ` · ${k.holders[0].name}` : "")))] : null));
    d.classList.add("open"); d.setAttribute("aria-hidden", "false"); $("#scrim").hidden = false;
    if (push) history.replaceState(null, "", "#" + id);
    render();
  }
  function closeDrawer() {
    $("#drawer").classList.remove("open"); $("#drawer").setAttribute("aria-hidden", "true"); $("#scrim").hidden = true;
    state.sel = null; history.replaceState(null, "", location.pathname); render();
  }
  function route() { const id = location.hash.slice(1); if (id && state.byId[id]) openNode(id, false); }

  // ---- eventos
  $("#q").addEventListener("input", e => { state.q = e.target.value; render(); });
  document.querySelectorAll("[data-filter]").forEach(b => b.addEventListener("click", () => {
    state.filter = b.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach(x => x.classList.toggle("on", x === b)); render();
  }));
  $("#btn-expand").addEventListener("click", e => { state.allOpen = !state.allOpen; e.target.textContent = state.allOpen ? "Contraer todo" : "Expandir todo"; render(); });
  $("#btn-log").addEventListener("click", async () => {
    const entries = await (await fetch("/api/changelog")).json();
    $("#log-list").replaceChildren(...entries.map(x => el("li", {}, el("b", {}, fmtDate(x.date)), x.text)));
    $("#log").showModal();
  });
  $("#scrim").addEventListener("click", closeDrawer);
  addEventListener("keydown", e => {
    if (e.key === "Escape") closeDrawer();
    if (e.key === "/" && document.activeElement !== $("#q")) { e.preventDefault(); $("#q").focus(); }
  });
  addEventListener("hashchange", route);
  load();
})();
