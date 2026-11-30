(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // ------------------------------------------------ tema + lluvia Matrix
  const root = document.documentElement;
  const setTheme = t => { root.dataset.theme = t; try { localStorage.setItem("theme", t); } catch (e) {} };
  $("#btn-theme").addEventListener("click", () => setTheme(root.dataset.theme === "csi" ? "classic" : "csi"));

  const clock = () => { const t = new Date().toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" }); $("#clock").textContent = t; $("#clock2").textContent = t; };
  clock(); setInterval(clock, 30000);

  // ------------------------------------------------ pestañas
  let view = "inst";
  function showView(v) {
    view = v;
    $$(".tab").forEach(t => t.classList.toggle("on", t.dataset.view === v));
    $$(".view").forEach(x => x.hidden = x.id !== "view-" + v);
    $(".controls").hidden = !(v === "inst" || v === "links");
    $("#inst-chips").hidden = v !== "inst";
    $("#stats").hidden = v !== "inst";
    window.dispatchEvent(new CustomEvent("view", { detail: v }));
    try { sessionStorage.setItem("view", v); } catch (e) {}
  }
  $$(".tab").forEach(t => t.addEventListener("click", () => showView(t.dataset.view)));

  // ------------------------------------------------ resto: espera a que cargue app.js
  document.addEventListener("portal:ready", () => {
    const P = window.Portal, el = P.el, norm = P.norm, ex = P.state.extra;
    const partyOf = sig => ex.partidos.find(p => p.siglas === sig);

    // iconos en pestañas
    const TI = { elec: "electoral", inst: "legislativo", auto: "territorial", parl: "constitucional", links: "otros", gallery: "corona" };
    $$(".tab").forEach(t => t.prepend(P.icon(TI[t.dataset.view])));

    // cifras
    const nLinks = new Set([...P.state.nodes.flatMap(n => n.links.map(l => l.url)), ...ex.enlaces.flatMap(g => g.links.map(l => l[1]))]).size;
    const stat = (n, t) => el("div", { class: "stat" }, el("b", {}, String(n)), el("span", {}, t));
    $("#stats").replaceChildren(
      stat(P.state.nodes.length, "instituciones"),
      stat(Object.keys(ex.autonomias).length, "territorios autónomos"),
      stat(P.state.nodes.filter(n => n.id.startsWith("m-")).length + 3, "carteras de gobierno"),
      stat(ex.partidos.length, "partidos"),
      stat(nLinks, "enlaces oficiales"));

    // ---- mapa de autonomías (cartograma)
    const POS = { // id: [col, fila, ancho, alto]
      "ca-galicia": [0, 0, 1, 2], "ca-asturias": [1, 0], "ca-cantabria": [2, 0], "ca-euskadi": [3, 0], "ca-navarra": [4, 0],
      "ca-cyl": [1, 1, 2, 1], "ca-larioja": [3, 1], "ca-aragon": [4, 1], "ca-cataluna": [5, 1],
      "ca-extremadura": [1, 2], "ca-madrid": [2, 2], "ca-clm": [3, 2], "ca-valencia": [4, 2], "ca-baleares": [6, 2],
      "ca-andalucia": [1, 3, 3, 1], "ca-murcia": [4, 3], "ca-canarias": [0, 4], "ca-ceuta": [2, 4], "ca-melilla": [4, 4]
    };
    const cnt = {};
    Object.entries(POS).sort((a, b) => a[1][1] - b[1][1] || a[1][0] - b[1][0]).forEach(([id]) => {
      const n = P.state.byId[id], a = ex.autonomias[id]; if (!n) return;
      const p = partyOf(a.partido), h0 = n.holders[0];
      cnt[a.partido] = (cnt[a.partido] || 0) + 1;
      const t = el("button", { class: "tile", style: `--p:${p ? p.color : "#888"}`,
        onclick: () => P.openNode(id), title: n.name },
        el("span", { class: "tf" }, el("img", { src: n.flag, alt: "", loading: "lazy" })),
        el("span", { class: "tn" }, n.name.replace("Ciudad Autónoma de ", "").replace("Comunidad Foral de ", "").replace("Principado de ", "").replace("Comunidad de ", "").replace("Región de ", "")),
        el("span", { class: "tp" }, h0 && h0.name ? h0.name : "—"),
        el("span", { class: "pchip" }, a.partido));
      $("#tilemap").append(t);
    });
    const total = Object.values(cnt).reduce((a, b) => a + b, 0);
    $("#partybar").replaceChildren(
      el("div", { class: "pb-bar" }, Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([s, n]) =>
        el("i", { style: `flex:${n};background:${(partyOf(s) || {}).color || "#888"}`, title: `${s}: ${n}` }, n > 1 ? s : ""))),
      el("p", { class: "pb-l" }, "Presidencias por partido: " + Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(" · ") + ` (${total} territorios; datos del autor, verificar tras las elecciones)`));

    // ---- hemiciclo
    const ORDER = ["sumar", "bildu", "erc", "bng", "psoe", "pnv", "cca", "junts", "upn", "pp", "vox"];
    let year = "2023";
    const seatsOf = y => ORDER.map(id => ex.partidos.find(p => p.id === id)).filter(Boolean)
      .map(p => ({ ...p, n: p["escanos_" + y] || 0 })).filter(p => p.n);
    function drawHemi() {
      const parts = seatsOf(year), N = parts.reduce((a, p) => a + p.n, 0);
      const svg = $("#hemi"); svg.replaceChildren();
      $("#hemi-c").replaceChildren(el("b", {}, N ? String(N) : "—"), el("span", {}, N ? `escaños · mayoría absoluta ${Math.floor(350 / 2) + 1}` : "sin resultados cargados"));
      $("#legend").replaceChildren(...parts.map(p => el("div", { class: "lg" }, el("i", { style: `background:${p.color}` }), el("b", {}, p.siglas), el("span", {}, String(p.n)))));
      $("#parl-note").textContent = year === "2023"
        ? "Elecciones del 23-J-2023, composición inicial de la XV legislatura (350 escaños). Cifras escritas de memoria por el autor: verifícalas en congreso.es. Colocación por afinidad ideológica aproximada, no es el reparto real de escaños en el hemiciclo."
        : "Resultados 2026 en la pestaña «Elecciones 29-N».";
      if (!N) return;
      const rows = 10, r0 = 85, r1 = 190, step = (r1 - r0) / (rows - 1);
      const radii = Array.from({ length: rows }, (_, i) => r0 + i * step), S = radii.reduce((a, b) => a + b, 0);
      const per = radii.map(r => Math.round(N * r / S)); per[rows - 1] += N - per.reduce((a, b) => a + b, 0);
      const seats = [];
      radii.forEach((r, i) => { for (let j = 0; j < per[i]; j++) {
        const a = Math.PI - (per[i] === 1 ? Math.PI / 2 : j * Math.PI / (per[i] - 1));
        seats.push({ a, i, x: 200 + r * Math.cos(a), y: 200 - r * Math.sin(a) }); } });
      seats.sort((u, v) => v.a - u.a || u.i - v.i);
      let k = 0;
      parts.forEach(p => { for (let m = 0; m < p.n; m++, k++) {
        const s = seats[k], c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("cx", s.x.toFixed(1)); c.setAttribute("cy", s.y.toFixed(1)); c.setAttribute("r", (N > 250 ? 4.3 : 6));
        c.setAttribute("fill", p.color); const t = document.createElementNS("http://www.w3.org/2000/svg", "title"); t.textContent = `${p.siglas}: ${p.n}`;
        c.append(t); svg.append(c); } });
    }
    $("#yearseg").replaceChildren(el("button", { class: "chip on", onclick: () => showView("elec") }, "Ver resultados 2026 en directo →"));
    drawHemi();

    $("#parties").replaceChildren(...ex.partidos.map(p => el("article", { class: "party", style: `--p:${p.color}` },
      el("h3", {}, el("span", { class: "pbadge", style: `--p:${p.color}` }, p.siglas.slice(0, 3)), el("span", {}, p.nombre)),
      p.lider ? el("p", { class: "pm" }, "Líder: " + p.lider) : null, p.ambito ? el("p", {}, "Ámbito: " + p.ambito) : null,
      el("p", {}, p.ideologia),
      p.escanos_2023 ? el("p", { class: "pm" }, `${p.escanos_2023} escaños (2023)`) : null,
      el("div", { class: "pl" }, el("a", { href: p.web, target: "_blank", rel: "noopener noreferrer" }, "Web oficial ↗"),
        el("a", { href: p.wiki, target: "_blank", rel: "noopener noreferrer" }, "Wikipedia ↗")))));

    // ---- directorio de enlaces
    function drawLinks() {
      const q = norm($("#q").value.trim()), out = [];
      const add = (title, items, color) => {
        const f = items.filter(([l, u]) => !q || norm(l + " " + u + " " + title).includes(q));
        if (f.length) out.push(el("section", { class: "lgroup", style: color ? `--c:${color}` : "" }, el("h3", {}, title),
          el("div", { class: "lgrid" }, f.map(([l, u]) => el("a", { href: u, target: "_blank", rel: "noopener noreferrer" },
            el("b", {}, l), el("span", {}, new URL(u).hostname.replace(/^www\./, "")))))));
      };
      ex.enlaces.forEach(g => add(g.grupo, g.links, "#00ff66"));
      P.state.branchList.forEach(b => {
        const seen = new Set(), items = [];
        P.state.nodes.filter(n => n.branch === b.id).forEach(n => n.links.forEach(l => {
          if (!seen.has(l.url)) { seen.add(l.url); items.push([`${n.name} — ${l.label}`, l.url]); } }));
        add(b.label, items, b.color);
      });
      $("#linkdir").replaceChildren(...(out.length ? out : [el("p", { class: "empty" }, "Sin enlaces para esa búsqueda.")]));
    }
    drawLinks();
    $("#q").addEventListener("input", () => view === "links" && drawLinks());

    // ---- galería
    $$(".shot").forEach(b => b.addEventListener("click", () => { $("#lb-img").src = b.dataset.img; $("#lightbox").showModal(); }));
    $("#lightbox").addEventListener("click", e => { if (e.target.id === "lightbox") e.target.close(); });

    let v0 = "inst"; try { v0 = sessionStorage.getItem("view") || "inst"; } catch (e) {}
    showView(v0);
  });
})();
