(function () {
  "use strict";
  var SESSION_KEY = "higanbana-news-key";   // nur sessionStorage: gilt bis der Tab geschlossen wird
  var enc = new TextEncoder();
  var boxes = Array.prototype.slice.call(document.querySelectorAll(".pin"));
  var form = document.getElementById("pin-form");
  var msg = document.getElementById("gate-msg");
  var card = document.getElementById("gate-card");
  var submitBtn = document.getElementById("pin-submit");
  var envelope = null, cryptoKey = null, busy = false, fails = 0;
  var objectUrls = [];

  function b64ToBytes(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function bytesToB64(u) { var s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "text") n.textContent = attrs[k]; else if (k === "class") n.className = attrs[k]; else n.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function setMsg(text, kind) { msg.textContent = text; msg.className = "gate-msg" + (kind ? " " + kind : ""); }

  function loadEnvelope() {
    if (envelope) return Promise.resolve(envelope);
    return fetch("data/content.enc", { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("content " + r.status);
      return r.json();
    }).then(function (e) { envelope = e; return e; });
  }

  function deriveKey(pin, env) {
    return crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64ToBytes(env.salt), iterations: env.iterations },
        base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
    });
  }

  function decryptContent(key, env) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(env.iv) }, key, b64ToBytes(env.ct)).then(function (buf) {
      return JSON.parse(new TextDecoder().decode(buf));
    });
  }

  function decryptMedia(src, mime) {
    return fetch(src).then(function (r) { if (!r.ok) throw new Error(src + " " + r.status); return r.arrayBuffer(); })
      .then(function (buf) {
        var all = new Uint8Array(buf);
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, cryptoKey, all.slice(12));
      }).then(function (plain) {
        var url = URL.createObjectURL(new Blob([plain], { type: mime }));
        objectUrls.push(url);
        return url;
      });
  }

  /* ---------- PIN-Eingabe ---------- */
  function pinValue() { return boxes.map(function (b) { return b.value; }).join(""); }
  function clearPin() { boxes.forEach(function (b) { b.value = ""; b.classList.remove("filled"); }); boxes[0].focus(); }
  boxes.forEach(function (box, i) {
    box.addEventListener("input", function () {
      var v = box.value.replace(/\D/g, "");
      if (v.length > 1) {   // eingefügt oder Autofill: auf die Felder verteilen
        v.split("").slice(0, 4 - i).forEach(function (d, j) { boxes[i + j].value = d; boxes[i + j].classList.add("filled"); });
        var next = Math.min(i + v.length, 3); boxes[next].focus();
      } else {
        box.value = v;
        box.classList.toggle("filled", !!v);
        if (v && i < 3) boxes[i + 1].focus();
      }
      if (/^\d{4}$/.test(pinValue())) tryUnlock();
    });
    box.addEventListener("keydown", function (e) {
      if (e.key === "Backspace" && !box.value && i > 0) { boxes[i - 1].value = ""; boxes[i - 1].classList.remove("filled"); boxes[i - 1].focus(); e.preventDefault(); }
      else if (e.key === "ArrowLeft" && i > 0) { boxes[i - 1].focus(); e.preventDefault(); }
      else if (e.key === "ArrowRight" && i < 3) { boxes[i + 1].focus(); e.preventDefault(); }
    });
    box.addEventListener("focus", function () { box.select(); });
  });
  form.addEventListener("submit", function (e) { e.preventDefault(); tryUnlock(); });

  function tryUnlock() {
    var pin = pinValue();
    if (busy) return;
    if (!/^\d{4}$/.test(pin)) { setMsg("Bitte alle vier Ziffern eingeben.", "warn"); return; }
    busy = true;
    card.classList.add("busy");
    submitBtn.disabled = true;
    setMsg("Einen Moment, die Seite wird entschlüsselt …", "info");
    var started = Date.now();
    loadEnvelope().then(function (env) {
      return deriveKey(pin, env).then(function (key) {
        return decryptContent(key, env).then(function (data) { return { key: key, data: data }; });
      });
    }).then(function (res) {
      cryptoKey = res.key;
      return crypto.subtle.exportKey("raw", res.key).then(function (raw) {
        try { sessionStorage.setItem(SESSION_KEY, bytesToB64(new Uint8Array(raw))); } catch (e) { /* privat-Modus */ }
        showContent(res.data);
      });
    }).catch(function (err) {
      if (err && err.name === "OperationError") {
        fails++;
        var wait = Math.max(0, Math.min(fails, 5) * 400 - (Date.now() - started));
        setTimeout(function () {
          card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
          setMsg("Das war leider nicht die richtige PIN – versuch's noch einmal.", "error");
          clearPin();
        }, wait);
      } else {
        console.warn(err);
        setMsg("Die Inhalte konnten gerade nicht geladen werden. Bitte später noch einmal versuchen.", "error");
      }
    }).then(function () { busy = false; card.classList.remove("busy"); submitBtn.disabled = false; });
  }

  /* ---------- Gespeicherte Sitzung (nur dieser Tab) ---------- */
  function tryResume() {
    var saved = null;
    try { saved = sessionStorage.getItem(SESSION_KEY); } catch (e) { /* ignore */ }
    if (!saved) { boxes[0].focus(); return; }
    setMsg("Einen Moment …", "info");
    loadEnvelope().then(function (env) {
      return crypto.subtle.importKey("raw", b64ToBytes(saved), { name: "AES-GCM" }, true, ["decrypt"]).then(function (key) {
        return decryptContent(key, env).then(function (data) { cryptoKey = key; showContent(data); });
      });
    }).catch(function () {
      try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
      setMsg("", ""); boxes[0].focus();
    });
  }

  document.getElementById("lock-btn").addEventListener("click", function () {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    objectUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    location.hash = ""; location.reload();
  });

  /* ---------- Inhalte anzeigen ---------- */
  function fmtDate(iso) {
    var d = new Date(iso + "T12:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("de-AT", { day: "2-digit", month: "long", year: "numeric" });
  }

  // Medien erst entschlüsseln, wenn sie in die Nähe des Bildschirms kommen (schont Handys)
  var mediaCache = {};
  function mediaUrl(src, mime) {
    if (!mediaCache[src]) mediaCache[src] = decryptMedia(src, mime);
    return mediaCache[src];
  }
  var lazyJobs = new Map();
  var lazyObserver = ("IntersectionObserver" in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting && lazyJobs.has(en.target)) { var job = lazyJobs.get(en.target); lazyJobs.delete(en.target); lazyObserver.unobserve(en.target); job(); }
    });
  }, { rootMargin: "600px 0px" }) : null;
  function whenNear(node, job) { if (lazyObserver) { lazyJobs.set(node, job); lazyObserver.observe(node); } else job(); }

  var gallery = [];   // alle Bilder der Seite in Lesereihenfolge (für Weiter/Zurück in der Großansicht)

  function imageTile(m, caption, cls, group) {
    var idx = gallery.length;
    gallery.push({ src: m.src, mime: m.mime, alt: m.alt || caption, caption: caption, group: group || "archiv" });
    var holder = el("div", { class: "media media-image loading-media " + (cls || "") });
    var btn = el("button", { type: "button", class: "media-zoom", "aria-label": "Vergrößern: " + (m.alt || caption) });
    var img = el("img", { alt: m.alt || caption, decoding: "async" });
    if (m.width && m.height) { img.width = m.width; img.height = m.height; holder.style.aspectRatio = m.width + " / " + m.height; }
    btn.appendChild(img);
    btn.appendChild(el("span", { class: "zoom-hint", "aria-hidden": "true", text: "⤢ Vergrößern" }));
    holder.appendChild(btn);
    btn._g = gallery[idx];   // Galerie-Eintrag merken, damit die Reihenfolge später umsortiert werden kann
    btn.addEventListener("click", function () { openLightbox(gallery.indexOf(btn._g)); });
    whenNear(holder, function () {
      mediaUrl(m.src, m.mime).then(function (url) {
        img.onload = function () { holder.classList.remove("loading-media"); holder.style.aspectRatio = ""; };
        img.src = url;
      }).catch(function (e) { console.warn(e); holder.classList.add("media-error"); });
    });
    return holder;
  }

  function renderMedia(m, title) {
    if (m.type === "youtube") {
      return el("div", { class: "media media-video" }, [el("iframe", {
        src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(m.id) + "?rel=0",
        title: m.title || title, loading: "lazy", allowfullscreen: "",
        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
        referrerpolicy: "strict-origin-when-cross-origin"
      })]);
    }
    if (m.type === "image") return imageTile(m, title);
    var holder = el("div", { class: "media media-video loading-media" });
    var v = el("video", { controls: "", preload: "metadata", playsinline: "" });
    holder.appendChild(v);
    whenNear(holder, function () {
      var jobs = [mediaUrl(m.src, m.mime).then(function (url) { v.src = url; })];
      if (m.poster) jobs.push(mediaUrl(m.poster, "image/webp").then(function (url) { v.poster = url; }));
      Promise.all(jobs).then(function () { holder.classList.remove("loading-media"); })
        .catch(function (e) { console.warn(e); holder.classList.add("media-error"); });
    });
    return holder;
  }

  function renderNews(list) {
    var host = document.getElementById("news-posts");
    host.textContent = "";
    if (!list || !list.length) { host.appendChild(el("p", { class: "loading", text: "Hier gibt es noch nichts zu sehen." })); return; }
    list.forEach(function (p, idx) {
      var meta = [];
      if (idx === 0) meta.push(el("span", { class: "badge-new", text: "Neueste" }));
      if (p.date) meta.push(el("time", { datetime: p.date, text: fmtDate(p.date) }));
      if (p.subtitle) meta.push(el("span", { class: "post-sub", text: p.subtitle }));
      var art = el("article", { class: "post post-news", id: "news-" + (p.id || idx) }, [
        el("header", { class: "post-head" }, [meta.length ? el("div", { class: "post-meta" }, meta) : null, el("h3", { text: p.title || "" })])
      ]);
      (p.media || []).forEach(function (m) { art.appendChild(renderMedia(m, p.title || "")); });
      if (p.text) art.appendChild(el("p", { class: "post-text", text: p.text }));
      host.appendChild(art);
    });
  }

  function renderRabe(list) {
    var host = document.getElementById("rabe-posts");
    host.textContent = "";
    if (!list || !list.length) { host.appendChild(el("p", { class: "loading", text: "Hier gibt es noch nichts zu sehen." })); return; }
    // Inhaltsverzeichnis
    var regular = list.filter(function (p) { return !p.special; });
    var lastRegular = regular.length ? regular[regular.length - 1] : null;
    var toc = el("nav", { class: "rabe-toc", "aria-label": "Alle Ausgaben" }, [el("p", { class: "toc-label", text: "Alle Ausgaben" })]);
    var tocList = el("ol", { class: "toc-list" });
    list.forEach(function (p) {
      tocList.appendChild(el("li", null, [el("a", { href: "#rabe-" + p.id, class: p.special ? "toc-special" : "" }, [
        el("span", { class: "toc-num", text: p.special ? "★" : (p.issue || "") }),
        el("span", { class: "toc-title", text: p.special ? (p.paper || p.title) : (p.headline || p.title) })
      ])]));
    });
    toc.appendChild(tocList);
    host.appendChild(toc);

    list.forEach(function (p) {
      var pagesN = (p.media || []).length;
      var badge = el("div", { class: "issue-badge" + (p.special ? " special" : ""), "aria-hidden": "true" }, [
        el("span", { class: "ib-label", text: p.special ? "Sonder" : "Nr." }), el("span", { class: "ib-num", text: p.issue || "" })
      ]);
      var meta = [];
      if (p === lastRegular) meta.push(el("span", { class: "badge-new", text: "Letzte Ausgabe" }));
      if (p.special) meta.push(el("span", { class: "badge-special", text: "Sonderausgabe" }));
      if (p.subtitle) meta.push(el("span", { class: "post-sub", text: p.subtitle }));
      meta.push(el("span", { class: "post-pages", text: pagesN + (pagesN === 1 ? " Seite" : " Seiten") }));
      var art = el("article", { class: "post post-rabe issue" + (p.special ? " issue-special" : ""), id: "rabe-" + p.id, "aria-labelledby": "rabe-h-" + p.id }, [
        el("header", { class: "post-head issue-head" }, [badge, el("div", { class: "issue-titles" }, [
          el("div", { class: "post-meta" }, meta),
          el("h3", { id: "rabe-h-" + p.id }, [el("span", { class: "issue-title", text: p.title }), p.headline ? el("span", { class: "issue-headline", text: p.headline }) : null])
        ])])
      ]);
      var grid = el("div", { class: "issue-pages pages-" + Math.min(pagesN, 2) });
      (p.media || []).forEach(function (m, i) {
        var cap = p.title + (pagesN > 1 ? " · Seite " + (i + 1) + "/" + pagesN : "");
        grid.appendChild(m.type === "image" ? imageTile(m, cap, "page") : renderMedia(m, cap));
      });
      art.appendChild(grid);
      if (p.text) art.appendChild(el("p", { class: "post-text", text: p.text }));
      host.appendChild(art);
    });
  }

  /* Die Tagebücher der Lalathekerin: Einträge aus data.tagebuch.entries.
     Die Liste in der Quelle ist chronologisch (neue Einträge werden am Ende angehängt, siehe "_hinweis_tagebuch").
     Anzeige (Wunsch von Yashiro): zwei Spalten – links die Buchformen (aufgeschlagenes Buch: Kapitel, Zusatzseiten,
     Sondereinträge im Querformat), rechts die Zwischeneinträge (Einzelblatt/Hochformat).
     In beiden Spalten steht der neueste Eintrag oben, die älteren darunter.
     Zuordnung eines Eintrags:
       1) Feld "form" ("buch" oder "zwischen"), falls in der Quelle gesetzt
       2) Bezeichnung/ID enthält "Zwischeneintrag" -> rechts; "Kapitel", "Zusatzseite", "Sondereintrag" -> links
       3) sonst nach Bildformat: Hochformat -> rechts, Querformat -> links */
  function diaryForm(p) {
    var f = String(p.form || "").toLowerCase();
    if (f === "buch" || f === "zwischen") return f;
    var key = ((p.id || "") + " " + (p.label || "")).toLowerCase();
    if (key.indexOf("zwischeneintrag") >= 0) return "zwischen";
    if (/kapitel|zusatzseite|sondereintrag/.test(key)) return "buch";
    var media = p.media || [];
    for (var i = 0; i < media.length; i++) {
      if (media[i].width && media[i].height) return media[i].height > media[i].width ? "zwischen" : "buch";
    }
    return "buch";
  }
  function diaryCard(p, idx) {
    var label = p.label || "";
    var title = p.title || label;
    var art = el("article", { class: "diary-card", id: "tagebuch-" + (p.id || idx), "aria-labelledby": "tagebuch-h-" + (p.id || idx) }, [
      el("header", { class: "diary-head" }, [
        label ? el("p", { class: "diary-label", text: label }) : null,
        el("h3", { id: "tagebuch-h-" + (p.id || idx), text: p.title || "" })
      ])
    ]);
    var media = p.media || [];
    var grid = el("div", { class: "diary-pages" });
    media.forEach(function (m, i) {
      var cap = (label ? label + ": " : "") + title + (media.length > 1 ? " · Seite " + (i + 1) + "/" + media.length : "");
      grid.appendChild(m.type === "image" ? imageTile(m, cap, "diary-page", "tagebuch") : renderMedia(m, cap));
    });
    art.appendChild(grid);
    if (p.text) art.appendChild(el("p", { class: "post-text", text: p.text }));
    return art;
  }
  function renderTagebuch(tb) {
    tb = tb || {};
    var list = Array.isArray(tb) ? tb : (tb.entries || []);
    var host = document.getElementById("tagebuch-posts");
    if (tb.title) document.getElementById("tagebuch-title").textContent = tb.title;
    if (tb.subtitle) document.getElementById("tagebuch-sub").textContent = tb.subtitle;
    host.textContent = "";
    if (!list.length) { host.appendChild(el("p", { class: "loading", text: "Hier gibt es noch nichts zu sehen." })); return; }
    // neueste zuerst: Quelle ist chronologisch (älteste zuerst) -> umdrehen; hat jeder Eintrag ein Datum, nach Datum absteigend
    var ordered = list.map(function (p, i) { return { p: p, i: i }; });
    var allDated = list.every(function (p) { return p.date && !isNaN(Date.parse(p.date)); });
    ordered.sort(function (a, b) {
      if (allDated) { var d = Date.parse(b.p.date) - Date.parse(a.p.date); if (d) return d; }
      return b.i - a.i;
    });
    var cols = [
      { form: "buch", title: "Buchformen", items: [] },
      { form: "zwischen", title: "Zwischeneinträge", items: [] }
    ];
    ordered.forEach(function (o) { cols[diaryForm(o.p) === "zwischen" ? 1 : 0].items.push(o); });
    var galleryStart = gallery.length;
    cols.forEach(function (c) {
      var col = el("div", { class: "diary-col diary-col-" + c.form, role: "group", "aria-labelledby": "tagebuch-col-" + c.form }, [
        el("h3", { class: "diary-col-title", id: "tagebuch-col-" + c.form, text: c.title })
      ]);
      c.items.forEach(function (o) { col.appendChild(diaryCard(o.p, o.i)); });
      host.appendChild(col);
    });
    // Blätterreihenfolge in der Großansicht bleibt die Reihenfolge der Quelle (unabhängig von der Spalten-Anzeige)
    var added = gallery.splice(galleryStart);
    var pos = {};
    list.forEach(function (p, i) { (p.media || []).forEach(function (m) { if (m.src && !(m.src in pos)) pos[m.src] = i; }); });
    added.forEach(function (g, k) { g._k = k; });
    added.sort(function (a, b) {
      var d = (a.src in pos ? pos[a.src] : 0) - (b.src in pos ? pos[b.src] : 0);
      return d || (a._k - b._k);
    });
    added.forEach(function (g) { delete g._k; gallery.push(g); });
  }
  /* ---------- Reiter (FC-News | Der Rote Rabe | Die Tagebücher der Lalathekerin) ---------- */
  var TABS = ["news", "rabe", "tagebuch"];
  var currentTab = null;
  function tabFromHash() {
    var h = (location.hash || "").slice(1);
    if (TABS.indexOf(h) >= 0) return h;
    // Sprungmarken innerhalb eines Bereichs, z. B. #rabe-ausgabe-05 oder #tagebuch-kapitel-01
    for (var i = 0; i < TABS.length; i++) if (h.indexOf(TABS[i] + "-") === 0) return TABS[i];
    return null;
  }
  function jumpInstant(top) {
    // ohne Scroll-Animation, auch wenn html { scroll-behavior: smooth } gesetzt ist
    try { window.scrollTo({ top: top, left: 0, behavior: "instant" }); } catch (e) { window.scrollTo(0, top); }
  }
  function selectTab(name, opts) {
    opts = opts || {};
    if (TABS.indexOf(name) < 0) name = "news";
    TABS.forEach(function (t) {
      var on = t === name;
      var tab = document.getElementById("tab-" + t);
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(t).hidden = !on;
    });
    currentTab = name;
    if (opts.hash !== false && location.hash !== "#" + name) {
      try { history.replaceState(null, "", location.pathname + location.search + "#" + name); } catch (e) { /* ignore */ }
    }
    if (opts.anchor) {
      var el2 = document.getElementById(opts.anchor);
      if (el2) { jumpInstant(el2.getBoundingClientRect().top + window.scrollY - (document.querySelector(".nav").offsetHeight + 12)); return; }
    }
    // Reiterwechsel scrollt nicht (kein Sprung)
  }
  document.querySelectorAll(".news-tab").forEach(function (tab) {
    tab.addEventListener("click", function () { selectTab(tab.getAttribute("data-tab")); });
    // Kein Fokus per Maus/Tipp -> der Browser scrollt den Reiter nicht in den sichtbaren Bereich (Seite springt nicht)
    tab.addEventListener("mousedown", function (e) { e.preventDefault(); });
  });
  document.querySelector(".news-tabs").addEventListener("keydown", function (e) {
    var i = TABS.indexOf(currentTab), j = null;
    if (e.key === "ArrowRight") j = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = TABS.length - 1;
    if (j === null) return;
    e.preventDefault();
    selectTab(TABS[j]);
    document.getElementById("tab-" + TABS[j]).focus();
  });
  // Links oben in der Leiste (FC-News, Der Rote Rabe, Tagebücher) schalten die Reiter um
  document.querySelectorAll('.nav-links a[href^="#"]').forEach(function (a) {
    a.addEventListener("click", function (e) {
      var t = a.getAttribute("href").slice(1);
      if (TABS.indexOf(t) < 0 || document.getElementById("content").hidden) return;
      e.preventDefault();
      selectTab(t);
    });
  });
  window.addEventListener("hashchange", function () {
    if (document.getElementById("content").hidden) return;
    var t = tabFromHash();
    if (!t) return;
    var h = location.hash.slice(1);
    selectTab(t, { hash: false, anchor: h !== t ? h : null });
  });

  function showContent(data) {
    document.getElementById("gate").hidden = true;
    document.getElementById("content").hidden = false;
    document.querySelectorAll("[data-unlocked-only]").forEach(function (n) { n.hidden = false; });
    gallery = [];
    renderNews(data.news);
    renderRabe(data.rabe);
    renderTagebuch(data.tagebuch);
    var h = location.hash.slice(1);
    var t = tabFromHash() || "news";
    selectTab(t, { hash: false, anchor: h && h !== t && document.getElementById(h) ? h : null });
    if (!(h && h !== t && document.getElementById(h))) jumpInstant(0);
  }

  /* ---------- Großansicht mit Weiter/Zurück ---------- */
  var lb = document.getElementById("lightbox"), lbImg = document.getElementById("lb-img"),
      lbStage = document.getElementById("lb-stage"), lbZoom = document.getElementById("lb-zoom"),
      lbPrev = document.getElementById("lb-prev"), lbNext = document.getElementById("lb-next"),
      lbCount = document.getElementById("lb-count"), lastFocus = null, lbIndex = -1;
  function showIndex(i) {
    if (i < 0 || i >= gallery.length) return;
    lbIndex = i;
    var g = gallery[i];
    document.getElementById("lb-title").textContent = g.caption;
    // Zähler und Blättern nur innerhalb desselben Bereichs (News/Roter Rabe bzw. Tagebücher)
    var range = groupRange(i);
    lbCount.textContent = (i - range[0] + 1) + " / " + (range[1] - range[0] + 1);
    lbPrev.disabled = i === range[0]; lbNext.disabled = i === range[1];
    lbImg.alt = g.alt;
    lbImg.removeAttribute("src");
    lbStage.classList.add("lb-loading");
    mediaUrl(g.src, g.mime).then(function (url) { if (lbIndex === i) { lbImg.src = url; lbStage.classList.remove("lb-loading"); } });
    lbStage.scrollTop = 0; lbStage.scrollLeft = 0;
    // Nachbarseiten schon vorbereiten
    if (gallery[i + 1]) mediaUrl(gallery[i + 1].src, gallery[i + 1].mime);
  }
  function groupOf(i) { return gallery[i] ? (gallery[i].group || "archiv") : null; }
  function groupRange(i) {
    var a = i, b = i;
    while (a > 0 && groupOf(a - 1) === groupOf(i)) a--;
    while (b < gallery.length - 1 && groupOf(b + 1) === groupOf(i)) b++;
    return [a, b];
  }
  function stepLightbox(dir) {
    var j = lbIndex + dir;
    if (lbIndex < 0 || j < 0 || j >= gallery.length || groupOf(j) !== groupOf(lbIndex)) return;
    showIndex(j);
  }
  function openLightbox(i) {
    lastFocus = document.activeElement;
    lb.hidden = false; document.body.classList.add("lb-open");
    setZoom(false);
    showIndex(i);
    document.getElementById("lb-close").focus();
  }
  function closeLightbox() { lb.hidden = true; document.body.classList.remove("lb-open"); lbImg.removeAttribute("src"); lbIndex = -1; if (lastFocus) lastFocus.focus(); }
  function setZoom(on) { lbStage.classList.toggle("zoomed", on); lbZoom.setAttribute("aria-pressed", on ? "true" : "false"); lbZoom.textContent = on ? "Einpassen" : "Zoom"; }
  lbZoom.addEventListener("click", function () { setZoom(!lbStage.classList.contains("zoomed")); });
  lbImg.addEventListener("click", function () { setZoom(!lbStage.classList.contains("zoomed")); });
  lbPrev.addEventListener("click", function () { stepLightbox(-1); });
  lbNext.addEventListener("click", function () { stepLightbox(1); });
  document.getElementById("lb-close").addEventListener("click", closeLightbox);
  lbStage.addEventListener("click", function (e) { if (e.target === lbStage) closeLightbox(); });
  document.addEventListener("keydown", function (e) {
    if (lb.hidden) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowRight") stepLightbox(1);
    else if (e.key === "ArrowLeft") stepLightbox(-1);
  });
  // Wischen am Handy (nur wenn nicht gezoomt)
  var touchX = null;
  lbStage.addEventListener("touchstart", function (e) { touchX = (!lbStage.classList.contains("zoomed") && e.touches.length === 1) ? e.touches[0].clientX : null; }, { passive: true });
  lbStage.addEventListener("touchend", function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX; touchX = null;
    if (Math.abs(dx) > 60) stepLightbox(dx < 0 ? 1 : -1);
  }, { passive: true });

  if (!window.crypto || !crypto.subtle) {
    setMsg("Dein Browser unterstützt die Entschlüsselung leider nicht. Bitte einen aktuellen Browser verwenden.", "error");
    submitBtn.disabled = true;
    return;
  }
  tryResume();
})();
