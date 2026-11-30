(function () {
  "use strict";

  var PLATFORMS = [
    { id: "tiktok", name: "تيك توك", handle: "@khareg.elnamat", color: "#1f1f1f", note: "قراءة من صفحة الحساب العامة." },
    { id: "youtube", name: "يوتيوب", handle: "@khareg.elnamat", color: "#d93025", note: "الأرقام من يوتيوب الرسمي وممكن تتأخر ساعات أحيانا." },
    { id: "facebook", name: "فيسبوك", handle: "يوم عادى", color: "#1a73e8", note: "من Business Suite، بيتحدث كل ساعة." }
  ];
  var REFRESH_MS = 5 * 60 * 1000;
  var data = { tiktok: null, youtube: null, facebook: null };
  var lastLoad = null;
  var failed = [];

  function n(x) { return Number(x || 0).toLocaleString("en-US"); }
  function sum(p) { return p.videos.reduce(function (a, v) { return a + (v.views || 0); }, 0); }
  function dayOf(iso) { return new Date(iso).getDate(); }
  function fmtDate(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString("ar-EG", { day: "numeric", month: "long" });
  }
  function ago(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    var min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return "دلوقتي";
    if (min < 60) return "من " + min + " دقيقة";
    var h = Math.floor(min / 60);
    if (h < 24) return "من " + h + (h === 1 ? " ساعة" : h === 2 ? " ساعتين" : " ساعات");
    return "من " + Math.floor(h / 24) + " يوم";
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function byDay(videos) {
    var m = {};
    videos.forEach(function (v) {
      var d = dayOf(v.published);
      m[d] = (m[d] || 0) + (v.views || 0);
    });
    return Object.keys(m).map(function (k) { return { day: Number(k), views: m[k] }; })
      .sort(function (a, b) { return a.day - b.day; });
  }

  function columns(days, tint) {
    var wrap = el("div", "a-cols");
    wrap.style.gridTemplateColumns = "repeat(" + days.length + ", 1fr)";
    var max = Math.max.apply(null, days.map(function (d) { return d.views; }).concat([1]));
    days.forEach(function (d) {
      var c = el("div", "a-col");
      c.appendChild(el("span", "a-col-v", n(d.views)));
      var bar = el("span", "a-col-bar");
      var i = document.createElement("i");
      i.style.height = Math.max(4, (d.views / max) * 100) + "%";
      i.style.background = tint;
      bar.appendChild(i);
      c.appendChild(bar);
      c.appendChild(el("span", "a-col-d", String(d.day)));
      wrap.appendChild(c);
    });
    return wrap;
  }

  function bars(videos, tint) {
    var wrap = el("div", "a-bars");
    var max = Math.max.apply(null, videos.map(function (v) { return v.views; }).concat([1]));
    videos.forEach(function (v) {
      var vb = el("div", "a-vb");
      var top = el("div", "a-vb-top");
      top.appendChild(el("span", "a-vb-t", v.title));
      top.appendChild(el("b", null, n(v.views)));
      vb.appendChild(top);
      var track = el("div", "a-vb-track");
      var i = document.createElement("i");
      i.style.width = Math.max(2, (v.views / max) * 100) + "%";
      i.style.background = tint;
      track.appendChild(i);
      vb.appendChild(track);
      var sub = fmtDate(v.published);
      if (v.likes !== undefined && v.likes !== null) sub += " · " + n(v.likes) + " إعجاب";
      vb.appendChild(el("small", null, sub));
      wrap.appendChild(vb);
    });
    return wrap;
  }

  function loaded() { return PLATFORMS.filter(function (p) { return data[p.id]; }); }

  function overview(main) {
    var plats = loaded();
    var total = plats.reduce(function (a, p) { return a + sum(data[p.id]); }, 0);
    var allVideos = plats.reduce(function (a, p) { return a + data[p.id].videos.length; }, 0);

    var hero = el("section", "a-hero");
    hero.appendChild(el("p", "a-hero-l", "إجمالي المشاهدات"));
    hero.appendChild(el("p", "a-hero-n", n(total)));
    hero.appendChild(el("p", "a-hero-s", allVideos + " فيديو · " + plats.length + " منصات"));
    var share = el("div", "a-share");
    share.setAttribute("aria-hidden", "true");
    plats.forEach(function (p) {
      var i = document.createElement("i");
      i.style.flex = Math.max(1, sum(data[p.id]));
      i.style.background = p.color;
      share.appendChild(i);
    });
    hero.appendChild(share);
    main.appendChild(hero);

    var tiles = el("div", "a-tiles");
    PLATFORMS.forEach(function (p) {
      var t = el("a", "a-tile");
      t.href = "#/" + p.id;
      var dot = el("span", "a-dot");
      dot.style.background = p.color;
      t.appendChild(dot);
      t.appendChild(el("span", "a-tile-n", data[p.id] ? n(sum(data[p.id])) : "—"));
      t.appendChild(el("span", "a-tile-l", p.name));
      var sharePct = data[p.id] && total ? Math.round((sum(data[p.id]) / total) * 100) + "% · " : "";
      t.appendChild(el("span", "a-tile-s", data[p.id] ? sharePct + data[p.id].videos.length + " فيديو" : "لسه بيحمّل"));
      tiles.appendChild(t);
    });
    main.appendChild(tiles);

    var all = [];
    plats.forEach(function (p) { all = all.concat(data[p.id].videos); });
    if (all.length) {
      var card = el("section", "a-card");
      card.appendChild(el("h2", null, "المشاهدات حسب يوم النشر"));
      card.appendChild(columns(byDay(all), "#0f766e"));
      card.appendChild(el("p", "a-note", "رقم اليوم من الشهر"));
      main.appendChild(card);

      var top3 = all.slice().sort(function (a, b) { return b.views - a.views; }).slice(0, 3);
      var card2 = el("section", "a-card");
      card2.appendChild(el("h2", null, "أعلى ٣ فيديوهات"));
      top3.forEach(function (v, i) {
        var row = el("div", "a-row");
        row.appendChild(el("span", "a-rank", String(i + 1)));
        var mid = el("span", "a-row-m");
        mid.appendChild(el("b", null, v.title));
        var owner = PLATFORMS.filter(function (p) { return data[p.id] && data[p.id].videos.indexOf(v) >= 0; })[0];
        mid.appendChild(el("small", null, (owner ? owner.name : "") + " · " + fmtDate(v.published)));
        row.appendChild(mid);
        row.appendChild(el("span", "a-row-n", n(v.views)));
        card2.appendChild(row);
      });
      main.appendChild(card2);
    }

    var newest = plats.map(function (p) { return data[p.id].updated; }).sort().pop();
    if (newest) main.appendChild(el("p", "a-foot", "آخر تحديث " + ago(newest) + ". التحديث التلقائي كل شوية دقايق."));
  }

  function platformScreen(main, p) {
    var d = data[p.id];
    if (!d) {
      main.appendChild(el("p", "a-err", "مش قادر أجيب بيانات " + p.name + " دلوقتي. جرّب تحديث."));
      return;
    }
    var s = sum(d);
    var best = d.videos.reduce(function (a, v) { return v.views > a.views ? v : a; }, d.videos[0]);
    var likes = d.videos.reduce(function (a, v) { return a + (v.likes || 0); }, 0);

    var hero = el("section", "a-hero");
    hero.style.background = p.color;
    hero.appendChild(el("p", "a-hero-l", p.name + " · ⁦" + p.handle + "⁩"));
    hero.appendChild(el("p", "a-hero-n", n(s)));
    hero.appendChild(el("p", "a-hero-s", "مشاهدة"));
    main.appendChild(hero);

    var stats = el("div", "a-stats");
    function stat(val, label) {
      var box = document.createElement("div");
      box.appendChild(el("b", null, val));
      box.appendChild(el("small", null, label));
      return box;
    }
    stats.appendChild(stat(String(d.videos.length), "فيديو"));
    stats.appendChild(stat(n(Math.round(s / Math.max(1, d.videos.length))), "متوسط الفيديو"));
    if (d.followers !== undefined && d.followers !== null) stats.appendChild(stat(n(d.followers), "متابع"));
    else stats.appendChild(stat(n(likes), "إعجاب"));
    main.appendChild(stats);

    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "حسب يوم النشر"));
    card.appendChild(columns(byDay(d.videos), p.color));
    card.appendChild(el("p", "a-note", "رقم اليوم من الشهر"));
    main.appendChild(card);

    var card2 = el("section", "a-card");
    card2.appendChild(el("h2", null, "كل الفيديوهات"));
    card2.appendChild(el("p", "a-note a-best", "الأعلى: " + best.title + " (" + n(best.views) + ")"));
    var sorted = d.videos.slice().sort(function (a, b) { return b.views - a.views; });
    card2.appendChild(bars(sorted, p.color));
    main.appendChild(card2);

    main.appendChild(el("p", "a-foot", p.note + " آخر تحديث " + ago(d.updated) + "."));
  }

  function route() {
    var h = location.hash.replace(/^#/, "") || "/";
    return h;
  }

  function render() {
    var main = document.getElementById("main");
    main.textContent = "";
    var r = route();
    document.querySelectorAll(".a-tabs a").forEach(function (a) {
      if (a.getAttribute("data-route") === r) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (r === "/") overview(main);
    else {
      var p = PLATFORMS.filter(function (x) { return "/" + x.id === r; })[0];
      if (p) platformScreen(main, p);
      else { location.hash = "#/"; return; }
    }
    var sub = document.getElementById("head-sub");
    if (lastLoad) sub.textContent = "حدّثت الأرقام " + ago(lastLoad.toISOString());
    if (failed.length) {
      main.insertBefore(el("p", "a-err", "مش قادر أجيب: " + failed.join("، ")), main.firstChild);
    }
  }

  function load(manual) {
    var btn = document.getElementById("refresh");
    var lbl = document.getElementById("refresh-label");
    btn.disabled = true;
    lbl.textContent = "جاري…";
    failed = [];
    var jobs = PLATFORMS.map(function (p) {
      return fetch("data/" + p.id + ".json?ts=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(p.id); return r.json(); })
        .then(function (j) { data[p.id] = j; })
        .catch(function () { failed.push(p.name); });
    });
    return Promise.all(jobs).then(function () {
      lastLoad = new Date();
      btn.disabled = false;
      lbl.textContent = "تحديث";
      render();
    });
  }

  document.getElementById("refresh").addEventListener("click", function () { load(true); });
  window.addEventListener("hashchange", render);
  load(false);
  setInterval(function () { load(false); }, REFRESH_MS);
  setInterval(render, 60000);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
