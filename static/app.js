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

  const ICONS = {
    corona: '<path d="M3 18h18l-1-10-5 4-3-6-3 6-5-4z"/>',
    legislativo: '<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>',
    ejecutivo: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>',
    judicial: '<path d="M12 4v16M6 20h12M5 7h14M5 7l-3 7a3 3 0 006 0zM19 7l-3 7a3 3 0 006 0z"/>',
    constitucional: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11"/>',
    otros: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>',
    territorial: '<path d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    militar: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.8L8 10.9l2.8-.3z"/>',
    seguridad: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4"/>',
    electoral: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M8 9l4-5 4 5M9 14h6"/>'
  };
  const icon = id => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONS[id] || ICONS.otros; return s;
  };

  // ---- miniaturas ilustradas (SVG propio) por sección
  const W = "#e8f3fb";
  const cols = (x0, n, gap, y, h, w = 6) => Array.from({ length: n }, (_, i) => `<rect x="${x0 + i * gap}" y="${y}" width="${w}" height="${h}" rx="1"/>`).join("");
  const SCENES = {
    legislativo: `<path d="M22 34L60 14l38 20z"/><rect x="22" y="34" width="76" height="5"/>${cols(27, 6, 13, 40, 24)}<rect x="18" y="64" width="84" height="4"/><rect x="14" y="68" width="92" height="4"/>`,
    ejecutivo: `<rect x="16" y="36" width="88" height="30"/><rect x="46" y="22" width="28" height="44"/><path d="M42 22l18-10 18 10z"/><path d="M60 12V3l9 3-9 3" stroke="${W}" fill="none" stroke-width="1.5"/>${[22,32,82,92].map(x => `<rect x="${x}" y="42" width="6" height="9" fill="#10202f"/>`).join("")}${[52,62].map(x => `<rect x="${x}" y="30" width="6" height="9" fill="#10202f"/>`).join("")}<rect x="55" y="52" width="10" height="14" fill="#10202f"/><rect x="10" y="66" width="100" height="5"/>`,
    judicial: `<rect x="58" y="14" width="4" height="46"/><rect x="26" y="20" width="68" height="4" rx="2"/><path d="M26 24l-13 24h26zM94 24l-13 24h26z" opacity=".9"/><rect x="44" y="60" width="32" height="6" rx="2"/><rect x="36" y="66" width="48" height="5"/><circle cx="60" cy="12" r="4"/>`,
    constitucional: `<path d="M18 30c14-4 28-2 42 6 14-8 28-10 42-6v32c-14-4-28-2-42 6-14-8-28-10-42-6z" opacity=".95"/><path d="M60 36v32" stroke="#10202f" stroke-width="2"/><path d="M26 40c10-2 20 0 28 4M26 48c10-2 20 0 28 4M66 44c8-4 18-6 28-4M66 52c8-4 18-6 28-4" stroke="#10202f" stroke-width="1.5" fill="none"/><rect x="12" y="68" width="96" height="4"/>`,
    otros: `<path d="M60 10l44 18-44 18L16 28z"/><path d="M16 40l44 18 44-18" fill="none" stroke="${W}" stroke-width="5"/><path d="M16 52l44 18 44-18" fill="none" stroke="${W}" stroke-width="5" opacity=".7"/>`,
    territorial: `${[[14,16],[34,16],[54,16],[74,16],[24,34],[44,34],[64,34],[84,34],[34,52],[54,52],[74,52]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="17" height="15" rx="3" opacity="${i % 3 ? .55 : .95}"/>`).join("")}<path d="M96 38c0 12-9 18-9 18s-9-6-9-18a9 9 0 0118 0z" fill="#f0a030" stroke="#10202f" stroke-width="2"/><circle cx="87" cy="38" r="3.5" fill="#10202f"/>`,
    militar: `<path d="M60 8l34 12v22c0 18-14 28-34 34-20-6-34-16-34-34V20z"/><path d="M60 26l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#10202f"/>`,
    seguridad: `<path d="M60 8l34 12v22c0 18-14 28-34 34-20-6-34-16-34-34V20z" opacity=".95"/><path d="M44 42l11 11 21-22" stroke="#10202f" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    electoral: `<rect x="20" y="38" width="80" height="32" rx="3"/><rect x="40" y="35" width="40" height="4" fill="#10202f"/><path d="M48 8h24v24H48z" opacity=".95"/><path d="M54 18l4 4 8-9" stroke="#10202f" stroke-width="3" fill="none"/><rect x="50" y="50" width="20" height="6" rx="2" fill="#10202f"/>`,
    corona: `<path d="M20 58L14 26l22 18 24-30 24 30 22-18-6 32z"/><rect x="20" y="62" width="80" height="8" rx="2"/>${[14,60,106].map(x => `<circle cx="${x}" cy="24" r="4"/>`).join("")}`
  };
  const scene = (id, color) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 120 80"); s.setAttribute("preserveAspectRatio", "xMidYMid meet"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = `<g fill="${W}" fill-opacity=".93" stroke="none">${SCENES[id] || SCENES.otros}</g>`;
    return s;
  };
  let figN = 0;
  const thumb = (bid, label, color) => {
    const bn = (state.extra.banners || {})[bid];
    const n = String(++figN).padStart(2, "0");
    return el("figure", { class: "banner" },
      bn ? el("img", { src: `/static/img/banners/${bid}.jpg`, alt: "", loading: "lazy" }) : scene(bid, color),
      el("figcaption", {}, el("span", {}, `Fig. ${n} · ${label}`),
        bn ? el("a", { href: bn.page, target: "_blank", rel: "noopener noreferrer" }, `Foto: ${bn.artist || "Wikimedia Commons"}${bn.license ? " · " + bn.license : ""}`) : null));
  };

  let _exp = []; try { _exp = JSON.parse(localStorage.getItem("expanded") || "[]"); } catch (e) {}
  const state = { expanded: new Set(_exp), nodes: [], byId: {}, branches: {}, q: "", filter: "all", open: new Set(), allOpen: false, sel: null };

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
    const r = await fetch("/api/nodes", { cache: "no-store" });
    const d = await r.json();
    state.nodes = d.nodes; state.branchList = d.branches; state.branches = Object.fromEntries(d.branches.map(b => [b.id, b]));
    try { state.extra = await (await fetch("/api/extra")).json(); if (!state.extra.autonomias) throw 0; }
    catch (e) { state.extra = { autonomias: {}, partidos: [], enlaces: [], banners: {} };
      document.body.prepend(el("div", { class: "warn" }, "⚠ El servidor está ejecutando una versión antigua. Reinícialo: systemctl --user restart portal-estado   (o Ctrl+C y python3 app.py serve)")); }
    state.byId = Object.fromEntries(d.nodes.map(n => [n.id, n]));
    render();
    route();
    window.Portal = { state, openNode, el, norm, icon, fmtDate, ICONS, render };
    document.dispatchEvent(new Event("portal:ready"));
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

  function saveExpanded() { try { localStorage.setItem("expanded", JSON.stringify([...state.expanded])); } catch (e) {} }
  function render() {
    const { vis, q } = visibleSet();
    const filtering = q || state.filter !== "all";
    // Corona
    const corona = state.byId.corona;
    const crown = $("#crown"); crown.replaceChildren(
      icon("corona"), el("small", {}, "LA CORONA"), el("div", { class: "n" }, corona.holders[0].name),
      el("div", { class: "r" }, "Rey de España · Jefe del Estado · Mando Supremo de las Fuerzas Armadas"));
    crown.onclick = () => openNode("corona");
    $("#n-att").textContent = state.nodes.filter(n => n.attention).length || "";

    // Paneles por rama (nodos cuyo padre es la Corona, agrupados por rama)
    const grid = $("#grid"); grid.replaceChildren(); figN = 0;
    for (const b of state.branchList) {
      const bid = b.id;
      if (bid === "corona") continue;
      const roots = state.nodes.filter(n => n.branch === bid && n.parent === "corona" && vis.has(n.id));
      if (!roots.length) continue;
      let head, list = roots;
      if (roots.length === 1) {            // rama con una sola raíz: la cabecera abre la raíz
        const r = roots[0], p = r.holders[0];
        head = [el("h2", { class: "link", onclick: () => openNode(r.id), tabindex: 0,
                  onkeydown: e => e.key === "Enter" && openNode(r.id) }, icon(bid), b.label),
                p ? el("p", { class: "lead" }, p.name ? [el("b", {}, highlight(p.name, q)), " · ", p.role] : [p.role, ": vacante"]) : null];
        list = state.nodes.filter(c => c.parent === r.id && vis.has(c.id) && c.branch === bid);
        if (!list.length) list = [];
      } else head = el("h2", {}, icon(bid), b.label);
      const tree = list.length ? el("ul", { class: "tree" }, list.map(r => item(r, vis, q, filtering))) : null;
      const hs = [].concat(head).filter(Boolean);
      const folded = !filtering && !state.allOpen && !state.expanded.has(bid);
      const sec = el("section", { class: "panel" + (folded ? " folded" : ""), style: `--c:${b.color}` },
        hs[0], thumb(bid, b.label, b.color), ...hs.slice(1), tree);
      if (tree) {
        const btn = el("button", { class: "fold", title: "Plegar / desplegar", "aria-expanded": String(!folded), onclick: e => {
          e.stopPropagation(); const f = sec.classList.toggle("folded");
          f ? state.expanded.delete(bid) : state.expanded.add(bid);
          btn.setAttribute("aria-expanded", String(!f)); saveExpanded();
          $("#btn-fold").textContent = document.querySelector(".panel:not(.folded)") ? "Plegar secciones" : "Desplegar secciones"; } },
          el("span", { class: "cnt" }, String(list.length)), el("span", { class: "chev" }, "▾"));
        sec.append(btn);
      }
      grid.append(sec);
    }
    $("#empty").hidden = grid.children.length > 0;
    $("#btn-fold").textContent = document.querySelector(".panel:not(.folded)") ? "Plegar secciones" : "Desplegar secciones";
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
    d.replaceChildren(el("div", { class: "wtitle" }, icon(n.branch), el("span", {}, b.label + " · ficha"),
        el("button", { class: "x", "aria-label": "Cerrar (Esc)", title: "Cerrar (Esc)", onclick: closeDrawer }, "×")),
      el("div", { class: "in" },
      n.path.length ? el("p", { class: "crumbs" }, n.path.map((p, i) => [i ? " › " : "", el("a", { onclick: () => openNode(p.id) }, p.name)])) : null,
      n.flag ? el("figure", { class: "flagbox" }, el("img", { src: n.flag, alt: "Bandera de " + n.name }),
        (state.extra.autonomias[n.id] && !state.extra.autonomias[n.id].flag_oficial) ? el("figcaption", {}, "Bandera esquemática, sin escudo (python3 app.py fetch-flags descarga la oficial)") : null) : null,
      !n.flag ? el("figure", { class: "flagbox" }, scene(n.branch, b.color)) : null,
      el("span", { class: "tag" }, b.label), el("h2", {}, n.name),
      autoInfo(n.id),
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
  function autoInfo(id) {
    const a = state.extra.autonomias[id]; if (!a) return null;
    const p = state.extra.partidos.find(x => x.siglas === a.partido || x.id === (a.partido || "").toLowerCase());
    const row = (k, v) => v ? [el("dt", {}, k), el("dd", {}, v)] : null;
    return el("dl", { class: "facts" },
      row("Capital", a.capital), row("Estatuto", a.estatuto), row("Parlamento", a.parlamento.nombre),
      row("Lenguas", a.lenguas),
      a.partido ? [el("dt", {}, "Partido del presidente"), el("dd", {}, el("span", { class: "pchip", style: `--p:${p ? p.color : "#888"}` }, a.partido))] : null);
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
  $("#btn-fold").addEventListener("click", e => {
    const anyOpen = document.querySelectorAll(".panel:not(.folded)").length > 0;
    state.allOpen = false;
    state.expanded = anyOpen ? new Set() : new Set(state.branchList.map(b => b.id));
    saveExpanded(); render();
  });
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
