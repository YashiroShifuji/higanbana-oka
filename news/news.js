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

  function renderMedia(m, title) {
    if (m.type === "youtube") {
      return el("div", { class: "media media-video" }, [el("iframe", {
        src: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(m.id) + "?rel=0",
        title: m.title || title, loading: "lazy", allowfullscreen: "",
        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
        referrerpolicy: "strict-origin-when-cross-origin"
      })]);
    }
    var holder = el("div", { class: "media media-" + m.type + " loading-media" });
    if (m.type === "image") {
      var btn = el("button", { type: "button", class: "media-zoom", "aria-label": "Bild vergrößern: " + (m.alt || title) });
      var img = el("img", { alt: m.alt || title });
      if (m.width && m.height) { img.width = m.width; img.height = m.height; }
      btn.appendChild(img);
      btn.appendChild(el("span", { class: "zoom-hint", "aria-hidden": "true", text: "⤢ Vergrößern" }));
      holder.appendChild(btn);
      decryptMedia(m.src, m.mime).then(function (url) {
        img.src = url; holder.classList.remove("loading-media");
        btn.addEventListener("click", function () { openLightbox(url, m.alt || title, title); });
      }).catch(function (e) { console.warn(e); holder.classList.add("media-error"); });
    } else if (m.type === "video") {
      var v = el("video", { controls: "", preload: "metadata", playsinline: "" });
      holder.appendChild(v);
      var jobs = [decryptMedia(m.src, m.mime).then(function (url) { v.src = url; })];
      if (m.poster) jobs.push(decryptMedia(m.poster, "image/webp").then(function (url) { v.poster = url; }));
      Promise.all(jobs).then(function () { holder.classList.remove("loading-media"); })
        .catch(function (e) { console.warn(e); holder.classList.add("media-error"); });
    }
    return holder;
  }

  function renderPosts(list, hostId, kind) {
    var host = document.getElementById(hostId);
    host.textContent = "";
    if (!list || !list.length) { host.appendChild(el("p", { class: "loading", text: "Hier gibt es noch nichts zu sehen." })); return; }
    list.forEach(function (p, idx) {
      var meta = [];
      if (kind === "news" && idx === 0) meta.push(el("span", { class: "badge-new", text: "Neueste" }));
      if (p.date) meta.push(el("time", { datetime: p.date, text: fmtDate(p.date) }));
      if (p.subtitle) meta.push(el("span", { class: "post-sub", text: p.subtitle }));
      var art = el("article", { class: "post post-" + kind, id: kind + "-" + (p.id || idx) }, [
        el("header", { class: "post-head" }, [
          meta.length ? el("div", { class: "post-meta" }, meta) : null,
          el("h3", { text: p.title || "" })
        ])
      ]);
      (p.media || []).forEach(function (m) { art.appendChild(renderMedia(m, p.title || "")); });
      if (p.text) art.appendChild(el("p", { class: "post-text", text: p.text }));
      host.appendChild(art);
    });
  }

  function showContent(data) {
    document.getElementById("gate").hidden = true;
    document.getElementById("content").hidden = false;
    document.querySelectorAll("[data-unlocked-only]").forEach(function (n) { n.hidden = false; });
    renderPosts(data.news, "news-posts", "news");
    renderPosts(data.rabe, "rabe-posts", "rabe");
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (target) setTimeout(function () { target.scrollIntoView(); }, 50); else window.scrollTo(0, 0);
  }

  /* ---------- Lightbox ---------- */
  var lb = document.getElementById("lightbox"), lbImg = document.getElementById("lb-img"),
      lbStage = document.getElementById("lb-stage"), lbZoom = document.getElementById("lb-zoom"), lastFocus = null;
  function openLightbox(url, alt, title) {
    lastFocus = document.activeElement;
    lbImg.src = url; lbImg.alt = alt;
    document.getElementById("lb-title").textContent = title;
    lb.hidden = false; document.body.classList.add("lb-open");
    setZoom(false);
    document.getElementById("lb-close").focus();
  }
  function closeLightbox() { lb.hidden = true; document.body.classList.remove("lb-open"); lbImg.removeAttribute("src"); if (lastFocus) lastFocus.focus(); }
  function setZoom(on) { lbStage.classList.toggle("zoomed", on); lbZoom.setAttribute("aria-pressed", on ? "true" : "false"); lbZoom.textContent = on ? "Einpassen" : "Zoom"; }
  lbZoom.addEventListener("click", function () { setZoom(!lbStage.classList.contains("zoomed")); });
  lbImg.addEventListener("click", function () { setZoom(!lbStage.classList.contains("zoomed")); });
  document.getElementById("lb-close").addEventListener("click", closeLightbox);
  lbStage.addEventListener("click", function (e) { if (e.target === lbStage) closeLightbox(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !lb.hidden) closeLightbox(); });

  if (!window.crypto || !crypto.subtle) {
    setMsg("Dein Browser unterstützt die Entschlüsselung leider nicht. Bitte einen aktuellen Browser verwenden.", "error");
    submitBtn.disabled = true;
    return;
  }
  tryResume();
})();
