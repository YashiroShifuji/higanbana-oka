(function () {
  "use strict";
  var CFG = window.HIGANBANA_CONFIG || {};
  var RANKS = [
    { key: "Shinzui", desc: "FC-Leitung", cls: "lead-group" },
    { key: "Kensei", desc: "Stellvertretung", cls: "lead-group" },
    { key: "Tsukikage", desc: "Stellvertretung", cls: "lead-group" },
    { key: "Hanabira", desc: "Feste Mitglieder", cls: "" },
    { key: "Wakaba", desc: "Neu dabei – Probezeit", cls: "" },
    { key: "Yokai", desc: "Twinks", cls: "dim" },
    { key: "Yurei", desc: "Länger abwesend", cls: "dim" }
  ];

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }

  /* ---------- Navigation ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var links = document.getElementById("nav-links");
  toggle.addEventListener("click", function () {
    var open = links.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.setAttribute("aria-label", open ? "Menü schließen" : "Menü öffnen");
  });
  links.addEventListener("click", function (e) {
    if (e.target.tagName === "A") { links.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }
  });
  var navAnchors = Array.prototype.slice.call(links.querySelectorAll("a"));
  if ("IntersectionObserver" in window) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          navAnchors.forEach(function (a) { a.classList.toggle("active", a.getAttribute("href") === "#" + en.target.id); });
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    navAnchors.forEach(function (a) { var s = document.querySelector(a.getAttribute("href")); if (s) spy.observe(s); });
  }

  /* ---------- Banner & Discord (aus config.js) ---------- */
  if (CFG.BANNER_URL) {
    var b = document.getElementById("hero-banner");
    var img = new Image();
    img.onload = function () { b.style.backgroundImage = "url('" + CFG.BANNER_URL + "')"; b.classList.add("has-banner"); };
    img.src = CFG.BANNER_URL;
  }
  if (CFG.DISCORD_INVITE && /^https:\/\//.test(CFG.DISCORD_INVITE)) {
    document.getElementById("cta-buttons").appendChild(
      el("a", { class: "btn btn-ghost", href: CFG.DISCORD_INVITE, target: "_blank", rel: "noopener", text: "Discord beitreten ↗" }));
  }

  /* ---------- Blütenblätter ---------- */
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce) {
    var box = document.querySelector(".petals");
    var count = window.innerWidth < 640 ? 12 : 22;
    for (var i = 0; i < count; i++) {
      var p = el("span", { class: "petal" + (i % 5 === 0 ? " red" : "") });
      var size = 0.6 + Math.random() * 0.8;
      p.style.left = (Math.random() * 100) + "vw";
      p.style.transform = "scale(" + size + ")";
      p.style.animationDuration = (12 + Math.random() * 14) + "s";
      p.style.animationDelay = (-Math.random() * 26) + "s";
      p.style.opacity = (0.35 + Math.random() * 0.45).toFixed(2);
      box.appendChild(p);
    }
  }

  /* ---------- Einblenden beim Scrollen ---------- */
  var revealEls = document.querySelectorAll(".section .wrap");
  if (!reduce && "IntersectionObserver" in window) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("visible"); ro.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    revealEls.forEach(function (w) { w.classList.add("reveal"); ro.observe(w); });
  }

  /* ---------- Daten laden ---------- */
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(url + ": " + r.status); return r.json(); });
  }

  var members = [];
  getJSON("data/members.json").then(function (list) {
    members = list;
    document.querySelectorAll("[data-member-count]").forEach(function (n) { n.textContent = list.length; });
    renderMembers(list);
    return getJSON("data/mounts.json");
  }).then(function (data) {
    initMounts(data);
  }).catch(function (err) {
    console.warn(err);
    document.querySelectorAll(".loading").forEach(function (n) { n.textContent = "Daten konnten nicht geladen werden."; });
  });

  function renderMembers(list) {
    var host = document.getElementById("member-groups");
    host.textContent = "";
    RANKS.forEach(function (r) {
      var ms = list.filter(function (m) { return m.rank === r.key; });
      if (!ms.length) return;
      var ul = el("ul", { class: "mlist" }, ms.map(function (m) {
        return el("li", null, [el("a", { href: m.lodestone_url, target: "_blank", rel: "noopener", text: m.name })]);
      }));
      host.appendChild(el("div", { class: "mgroup " + r.cls }, [
        el("h3", null, [r.key + " ", el("small", { text: r.desc }), el("span", { class: "n", text: ms.length + (ms.length === 1 ? " Mitglied" : " Mitglieder") })]),
        ul
      ]));
    });
  }


  /* ---------- Mount-Bilder ---------- */
  function mountPic(m) {
    if (!m.icon) {
      return el("span", { class: "mpic mpic-none", title: "Noch kein Bild", "aria-hidden": "true", text: "✿" });
    }
    var img = el("img", { src: m.icon, alt: m.name, width: "44", height: "44", loading: "lazy", decoding: "async" });
    var btn = el("button", { type: "button", class: "mpic", "aria-label": "Bild von " + m.name + " vergrößern", "aria-haspopup": "dialog" }, [img]);
    btn.addEventListener("click", function (e) { e.stopPropagation(); togglePop(m, btn); });
    btn.addEventListener("mouseenter", function () { if (hoverCapable) openPop(m, btn); });
    btn.addEventListener("mouseleave", function () { if (hoverCapable && !popPinned) closePop(); });
    return btn;
  }
  var hoverCapable = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var pop = null, popFor = null, popPinned = false, popOpenedAt = 0;
  function ensurePop() {
    if (pop) return pop;
    pop = el("div", { class: "mount-pop", id: "mount-pop", role: "dialog", "aria-modal": "false", hidden: "" });
    document.body.appendChild(pop);
    document.addEventListener("click", function (e) { if (pop && !pop.hidden && !pop.contains(e.target)) closePop(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePop(true); });
    window.addEventListener("resize", function () { closePop(); });
    document.getElementById("matrix-wrap").addEventListener("scroll", function () { if (Date.now() - popOpenedAt > 400) closePop(); }, { passive: true });
    return pop;
  }
  function openPop(m, btn) {
    ensurePop();
    popFor = btn;
    pop.textContent = "";
    var total = members.length;
    pop.setAttribute("aria-label", m.name);
    pop.appendChild(el("img", { src: m.image || m.icon, alt: m.name, width: "200", height: "200", decoding: "async" }));
    pop.appendChild(el("p", { class: "mp-name", text: m.name }));
    if (m.gameName) pop.appendChild(el("p", { class: "mp-game", text: "im Spiel: " + m.gameName }));
    if (m.source) pop.appendChild(el("p", { class: "mp-src", text: m.source }));
    pop.appendChild(el("p", { class: "mp-count", text: m.owners.length + " von " + total + " haben es" }));
    pop.hidden = false;
    popOpenedAt = Date.now();
    var r = btn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    var left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), window.innerWidth - pw - 8);
    var top = r.bottom + 10;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 10);
    pop.style.left = left + "px";
    pop.style.top = top + "px";
  }
  function togglePop(m, btn) {
    if (pop && !pop.hidden && popFor === btn && popPinned) { closePop(); return; }
    openPop(m, btn); popPinned = true;
  }
  function closePop(refocus) {
    if (!pop || pop.hidden) return;
    pop.hidden = true; popPinned = false;
    if (refocus && popFor) popFor.focus();
  }

  /* ---------- Mount-Matrix ---------- */
  var state = { tab: 0, filter: "", missing: false };
  var mountData = null;

  function initMounts(data) {
    mountData = data;
    var d = new Date(data.updated + "T12:00:00");
    document.getElementById("mount-stand").textContent = "Stand: " + d.toLocaleDateString("de-AT", { day: "2-digit", month: "2-digit", year: "numeric" });
    var tabs = document.getElementById("mount-tabs");
    data.tabs.forEach(function (t, i) {
      var btn = el("button", { class: "tab", role: "tab", type: "button", id: "tab-" + t.id, "aria-selected": i === 0 ? "true" : "false", "aria-controls": "matrix-wrap", text: t.title });
      btn.addEventListener("click", function () { selectTab(i); });
      btn.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          var n = (i + (e.key === "ArrowRight" ? 1 : -1) + data.tabs.length) % data.tabs.length;
          selectTab(n); tabs.children[n].focus();
        }
      });
      tabs.appendChild(btn);
    });
    document.getElementById("mount-filter").addEventListener("input", function (e) { state.filter = e.target.value.trim().toLowerCase(); renderMatrix(); });
    document.getElementById("mount-missing").addEventListener("change", function (e) { state.missing = e.target.checked; renderMatrix(); });
    renderMatrix();
  }

  function selectTab(i) {
    state.tab = i;
    Array.prototype.forEach.call(document.getElementById("mount-tabs").children, function (b, j) {
      b.setAttribute("aria-selected", j === i ? "true" : "false");
      b.tabIndex = j === i ? 0 : -1;
    });
    renderMatrix();
  }

  function renderMatrix() {
    var tab = mountData.tabs[state.tab];
    var total = members.length;
    var ownSets = tab.mounts.map(function (m) { var s = {}; m.owners.forEach(function (o) { s[o] = true; }); return s; });

    var headRow = el("tr", null, [el("th", { class: "who", scope: "col", text: "Mitglied" })]);
    tab.mounts.forEach(function (m) {
      headRow.appendChild(el("th", { class: "mcol", scope: "col" }, [
        mountPic(m),
        el("span", { class: "mname", text: m.name }),
        m.source ? el("span", { class: "msrc", text: m.source }) : null,
        el("span", { class: "mcount", title: m.owners.length + " von " + total + " Mitgliedern", text: m.owners.length + " / " + total })
      ]));
    });

    var tbody = el("tbody");
    var shown = 0;
    members.forEach(function (mem) {
      if (state.filter && mem.name.toLowerCase().indexOf(state.filter) === -1) return;
      var have = 0;
      ownSets.forEach(function (s) { if (s[mem.name]) have++; });
      if (state.missing && have === tab.mounts.length) return;
      shown++;
      var pct = tab.mounts.length ? Math.round(have / tab.mounts.length * 100) : 0;
      var tr = el("tr", null, [el("th", { class: "who", scope: "row" }, [
        el("a", { href: mem.lodestone_url, target: "_blank", rel: "noopener", text: mem.name }),
        el("span", { class: "rank", text: mem.rank }),
        el("div", { class: "prog" }, [
          el("span", { class: "prog-bar", "aria-hidden": "true" }, [(function () { var i = el("i"); i.style.width = pct + "%"; return i; })()]),
          el("span", { class: "prog-txt", text: have + "/" + tab.mounts.length })
        ])
      ])]);
      tab.mounts.forEach(function (m, idx) {
        var yes = !!ownSets[idx][mem.name];
        tr.appendChild(el("td", { class: yes ? "cell-yes" : "cell-no", title: mem.name + " – " + m.name + ": " + (yes ? "vorhanden" : "fehlt noch") }, [
          el("span", { class: "mk " + (yes ? "mk-yes" : "mk-no"), role: "img", "aria-label": yes ? "vorhanden" : "fehlt" })
        ]));
      });
      tbody.appendChild(tr);
    });
    if (!shown) {
      tbody.appendChild(el("tr", { class: "empty" }, [el("td", { colspan: String(tab.mounts.length + 1),
        text: state.missing && !state.filter ? "Alle haben hier schon alles – stark! 🌸" : "Kein Mitglied gefunden." })]));
    }

    var table = el("table", { class: "matrix" + (state.missing ? " only-missing" : "") }, [
      el("caption", { class: "sr-only", text: "Mounts " + tab.title + ": Mitglieder und welche Mounts sie besitzen" }),
      el("thead", null, [headRow]), tbody
    ]);
    var wrap = document.getElementById("matrix-wrap");
    wrap.textContent = "";
    wrap.appendChild(table);
  }
})();

/* ---------- Logo oben links: zurück ganz nach oben ---------- */
(function () {
  var brand = document.querySelector('.nav .brand[href="#top"]');
  if (!brand) return;
  brand.addEventListener("click", function (e) {
    e.preventDefault();
    var root = document.documentElement;
    root.style.scrollBehavior = "auto";
    root.scrollTop = 0; document.body.scrollTop = 0;
    try { window.scrollTo({ top: 0, left: 0, behavior: "instant" }); } catch (err) { window.scrollTo(0, 0); }
    setTimeout(function () { root.style.scrollBehavior = ""; }, 100);
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
  });
})();
