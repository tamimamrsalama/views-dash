(function () {
  "use strict";

  var PLATFORMS = [
    { id: "tiktok", name: "تيك توك", handle: "@khareg.elnamat", color: "#1f1f1f", note: "قراءة من صفحة الحساب العامة." },
    { id: "youtube", name: "يوتيوب", handle: "@khareg.elnamat", color: "#d93025", note: "الأرقام من يوتيوب الرسمي وممكن تتأخر ساعات أحيانا." },
    { id: "facebook", name: "فيسبوك", handle: "يوم عادى", color: "#1a73e8", note: "من Business Suite، بيتحدث كل ساعة." }
  ];
  var REFRESH_MS = 15 * 1000;
  var backfill = null;
  var vhist = null;
  var extra = { schedule: null, comments: null, goals: null, plan: null };
  var prevVals = {};
  var data = { tiktok: null, youtube: null, facebook: null };
  var history = null;
  var lastLoad = null;
  var failed = [];

  var ICONS = {
    tiktok: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M16.6 3c.4 2 1.9 3.6 4 3.9v3c-1.6 0-3-.5-4-1.3v6.9A6.1 6.1 0 1 1 10.4 9.3c.3 0 .7 0 1 .1v3.2a3 3 0 1 0 2.1 2.8V3h3.1z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/></svg>',
    analytics: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M9 21.5c0 .8.7 1.5 1.5 1.5h3c.8 0 1.5-.7 1.5-1.5V20H9v1.5zM12 2a7 7 0 0 0-3.9 12.8c.7.5 1.2 1.4 1.4 2.2h5c.2-.8.7-1.7 1.4-2.2A7 7 0 0 0 12 2z"/></svg>',
    home: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z"/></svg>'
  };

  function n(x) { return Number(x || 0).toLocaleString("en-US"); }
  function sum(p) { return p.videos.reduce(function (a, v) { return a + (v.views || 0); }, 0); }
  function validDate(iso) { return !!iso && Number.isFinite(new Date(iso).getTime()); }
  function dayOf(iso) { return validDate(iso) ? new Date(iso).getDate() : null; }
  function fmtDate(iso) {
    if (!validDate(iso)) return "تاريخ غير معروف";
    return new Date(iso).toLocaleDateString("ar-EG", { day: "numeric", month: "long" });
  }
  function fmtVideoDate(video) {
    return (video.date_approximate ? "تقريبًا " : "") + fmtDate(video.published);
  }
  function fmtTime(iso) {
    return new Date(iso).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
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
  function snapshotLabel(iso) {
    var date = new Date(iso);
    var when = date.toLocaleString("ar-EG", { timeZone: "Africa/Cairo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return "لقطة " + when + " بتوقيت القاهرة · عمرها " + ago(iso);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function iconSpan(id, cls) {
    var s = el("span", cls || "a-ic");
    s.innerHTML = ICONS[id];
    s.style.color = (id === "home") ? "currentColor" : PLATFORMS.filter(function (p) { return p.id === id; })[0].color;
    return s;
  }

  function byDay(videos) {
    var m = {};
    videos.forEach(function (v) {
      // Undated posts remain in headline totals and video lists, but cannot be grouped by publish day.
      var d = dayOf(v.published);
      if (d === null) return;
      m[d] = (m[d] || 0) + (v.views || 0);
    });
    return Object.keys(m).map(function (k) { return { day: Number(k), views: m[k] }; })
      .sort(function (a, b) { return a.day - b.day; });
  }

  function columns(days, tint) {
    var wrap = el("div", "a-cols");
    if (!days.length) {
      wrap.appendChild(el("p", "a-note", "لا توجد تواريخ نشر معروفة لعرضها."));
      return wrap;
    }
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
      var sub = fmtVideoDate(v);
      if (v.likes !== undefined && v.likes !== null) sub += " · " + n(v.likes) + " إعجاب";
      vb.appendChild(el("small", null, sub));
      wrap.appendChild(vb);
    });
    return wrap;
  }

  /* ---- time-series chart (SVG, hand-rolled) ---- */
  var ICON_PATH = {
    tiktok: "M16.6 3c.4 2 1.9 3.6 4 3.9v3c-1.6 0-3-.5-4-1.3v6.9A6.1 6.1 0 1 1 10.4 9.3c.3 0 .7 0 1 .1v3.2a3 3 0 1 0 2.1 2.8V3h3.1z",
    youtube: "M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15.2V8.8L15.5 12 10 15.2z",
    facebook: "M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z",
    total: "M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z"
  };

  function histPoints() {
    return (history && history.points && history.points.length) ? history.points : [];
  }

  function compact(v) {
    if (v >= 1000000) return (Math.round(v / 100000) / 10) + "M";
    if (v >= 1000) return (Math.round(v / 100) / 10) + "k";
    return String(Math.round(v));
  }

  function lineChart(points, keys) {
    // keys: [{id,label,color,width}]
    var W = 340, H = 260, PADL = 34, PADR = 74, PADT = 14, PADB = 24;
    var wrap = el("div", "a-chart");
    wrap.setAttribute("dir", "ltr");
    if (points.length < 2) {
      wrap.appendChild(el("p", "a-note", "الرسم البياني هيبدأ يتجمّع مع الوقت (لسه محتاج نقطتين بيانات)."));
      return wrap;
    }
    var NS = "http://www.w3.org/2000/svg";
    var ts = points.map(function (p) { return new Date(p.t).getTime(); });
    var t0 = ts[0], t1 = ts[ts.length - 1];
    var max = 1;
    points.forEach(function (p) {
      keys.forEach(function (k) { if ((p[k.id] || 0) > max) max = p[k.id]; });
    });
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("width", "100%");
    function X(t) { return PADL + (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * (W - PADL - PADR)); }
    function Y(v) { return PADT + (1 - v / max) * (H - PADT - PADB); }
    function txt(x, y, anchor, size, fill, weight, str) {
      var t = document.createElementNS(NS, "text");
      t.setAttribute("x", x); t.setAttribute("y", y);
      t.setAttribute("text-anchor", anchor);
      t.setAttribute("font-size", size);
      t.setAttribute("fill", fill);
      if (weight) t.setAttribute("font-weight", weight);
      t.textContent = str;
      svg.appendChild(t);
    }
    // grid + y labels (big)
    for (var g = 0; g <= 3; g++) {
      var gv = max * g / 3, gy = Y(gv);
      var line = document.createElementNS(NS, "line");
      line.setAttribute("x1", PADL); line.setAttribute("x2", W - PADR);
      line.setAttribute("y1", gy); line.setAttribute("y2", gy);
      line.setAttribute("stroke", "rgba(0,0,0,.08)");
      svg.appendChild(line);
      txt(PADL - 5, gy + 4, "end", 11, "rgba(0,0,0,.55)", null, compact(gv));
    }
    // series
    keys.forEach(function (k) {
      var xsA = ts.map(function (t) { return X(t); });
      var ysA = points.map(function (p) { return Y(p[k.id] || 0); });
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", smoothPath(xsA, ysA));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", k.color);
      path.setAttribute("stroke-width", k.width || 2.8);
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
      var c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", X(t1)); c.setAttribute("cy", Y(points[points.length - 1][k.id] || 0));
      c.setAttribute("r", 4); c.setAttribute("fill", k.color);
      svg.appendChild(c);
    });
    // end labels: icon chip + value + name, spread so they never overlap
    var labs = keys.map(function (k) {
      return { k: k, y: Y(points[points.length - 1][k.id] || 0) };
    }).sort(function (a, b) { return a.y - b.y; });
    labs.forEach(function (l) { l.y = Math.max(18, Math.min(H - PADB - 10, l.y)); });
    for (var i = 1; i < labs.length; i++) {
      if (labs[i].y - labs[i - 1].y < 40) labs[i].y = labs[i - 1].y + 40;
    }
    if (labs.length && labs[labs.length - 1].y > H - PADB - 10) {
      var over = labs[labs.length - 1].y - (H - PADB - 10);
      labs.forEach(function (l) { l.y -= over; });
      labs.forEach(function (l) { l.y = Math.max(16, l.y); });
    }
    labs.forEach(function (l) {
      var k = l.k;
      var lastVal = points[points.length - 1][k.id] || 0;
      var cx = W - PADR + 13;
      // connector from line end to chip when spread moved it
      var cy0 = Y(lastVal);
      if (Math.abs(cy0 - l.y) > 4) {
        var conn = document.createElementNS(NS, "line");
        conn.setAttribute("x1", X(t1) + 5); conn.setAttribute("y1", cy0);
        conn.setAttribute("x2", cx - 10); conn.setAttribute("y2", l.y);
        conn.setAttribute("stroke", k.color); conn.setAttribute("stroke-width", "1");
        conn.setAttribute("opacity", ".45");
        svg.appendChild(conn);
      }
      var chip = document.createElementNS(NS, "circle");
      chip.setAttribute("cx", cx); chip.setAttribute("cy", l.y);
      chip.setAttribute("r", 9); chip.setAttribute("fill", k.color);
      svg.appendChild(chip);
      var gi = document.createElementNS(NS, "g");
      gi.setAttribute("transform", "translate(" + (cx - 7.5) + "," + (l.y - 7.5) + ") scale(0.625)");
      var ip = document.createElementNS(NS, "path");
      ip.setAttribute("d", ICON_PATH[k.id] || ICON_PATH.total);
      ip.setAttribute("fill", "#fff");
      gi.appendChild(ip);
      svg.appendChild(gi);
      txt(cx + 14, l.y - 1, "start", 13, k.color, "700", n(lastVal));
      txt(cx + 14, l.y + 12, "start", 10, k.color, null, k.label);
    });
    // x-axis time labels (big)
    txt(PADL, H - 4, "start", 11, "rgba(0,0,0,.55)", null, fmtTime(points[0].t));
    txt(W - PADR, H - 4, "end", 11, "rgba(0,0,0,.55)", null, fmtTime(points[points.length - 1].t));
    wrap.appendChild(svg);
    return wrap;
  }

  /* monotone cubic (Fritsch-Carlson): smooth curve, no overshoot past data values */
  function smoothPath(xs, ys) {
    var n = xs.length;
    if (n < 3) {
      return xs.map(function (x, i) { return (i ? "L" : "M") + x.toFixed(1) + " " + ys[i].toFixed(1); }).join(" ");
    }
    var dx = [], m = [], i;
    for (i = 0; i < n - 1; i++) {
      dx.push(xs[i + 1] - xs[i]);
      m.push((ys[i + 1] - ys[i]) / dx[i]);
    }
    var t = [m[0]];
    for (i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) t.push(0);
      else {
        var w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
        t.push((w1 + w2) / (w1 / m[i - 1] + w2 / m[i]));
      }
    }
    t.push(m[n - 2]);
    for (i = 0; i < n - 1; i++) {
      if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; }
      else {
        var a = t[i] / m[i], b = t[i + 1] / m[i];
        var s2 = a * a + b * b;
        if (s2 > 9) {
          var ta = 3 / Math.sqrt(s2);
          t[i] = ta * a * m[i];
          t[i + 1] = ta * b * m[i];
        }
      }
    }
    var d = "M" + xs[0].toFixed(1) + " " + ys[0].toFixed(1);
    for (i = 0; i < n - 1; i++) {
      var c1x = xs[i] + dx[i] / 3, c1y = ys[i] + t[i] * dx[i] / 3;
      var c2x = xs[i + 1] - dx[i] / 3, c2y = ys[i + 1] - t[i + 1] * dx[i] / 3;
      d += "C" + c1x.toFixed(1) + " " + c1y.toFixed(1) + " " + c2x.toFixed(1) + " " + c2y.toFixed(1) + " " + xs[i + 1].toFixed(1) + " " + ys[i + 1].toFixed(1);
    }
    return d;
  }

  /* small multiples: one row per series, own scale, label exactly at line end */
  function multiChart(points, keys) {
    var W = 340, RH = 62, PADL = 30, PADR = 74, PADT = 12, PADB = 8;
    var wrap = el("div", "a-chart");
    wrap.setAttribute("dir", "ltr");
    if (points.length < 2) {
      wrap.appendChild(el("p", "a-note", "الرسم البياني هيبدأ يتجمّع مع الوقت (لسه محتاج نقطتين بيانات)."));
      return wrap;
    }
    var NS = "http://www.w3.org/2000/svg";
    var ts = points.map(function (p) { return new Date(p.t).getTime(); });
    var t0 = ts[0], t1 = ts[ts.length - 1];
    function X(t) { return PADL + (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * (W - PADL - PADR)); }
    keys.forEach(function (k, ki) {
      var svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 " + W + " " + RH);
      svg.setAttribute("width", "100%");
      var vals = points.map(function (p) { return p[k.id] || 0; });
      var vmin = Math.min.apply(null, vals), vmax = Math.max.apply(null, vals);
      var pad = (vmax - vmin) * 0.2;
      if (pad < Math.max(vmax * 0.01, 1)) pad = Math.max(vmax * 0.01, 1);
      vmin = Math.max(0, vmin - pad); vmax = vmax + pad;
      function Y(v) { return PADT + (1 - (v - vmin) / (vmax - vmin)) * (RH - PADT - PADB); }
      function txt(x, y, anchor, size, fill, weight, str) {
        var t = document.createElementNS(NS, "text");
        t.setAttribute("x", x); t.setAttribute("y", y);
        t.setAttribute("text-anchor", anchor);
        t.setAttribute("font-size", size);
        t.setAttribute("fill", fill);
        if (weight) t.setAttribute("font-weight", weight);
        t.textContent = str;
        svg.appendChild(t);
      }
      // min/max gridlines
      [vmin, vmax].forEach(function (gv, gi) {
        var gy = Y(gv);
        var gl = document.createElementNS(NS, "line");
        gl.setAttribute("x1", PADL); gl.setAttribute("x2", W - PADR);
        gl.setAttribute("y1", gy); gl.setAttribute("y2", gy);
        gl.setAttribute("stroke", "rgba(0,0,0,.08)");
        svg.appendChild(gl);
        txt(PADL - 4, gy + 3, "end", 10, "rgba(0,0,0,.5)", null, compact(gv));
      });
      // series path
      var xsA = ts.map(function (t) { return X(t); });
      var ysA = points.map(function (p) { return Y(p[k.id] || 0); });
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", smoothPath(xsA, ysA));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", k.color);
      path.setAttribute("stroke-width", k.width || 2.8);
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
      var lastVal = points[points.length - 1][k.id] || 0;
      var cy0 = Y(lastVal);
      var dot = document.createElementNS(NS, "circle");
      dot.setAttribute("cx", X(t1)); dot.setAttribute("cy", cy0);
      dot.setAttribute("r", 4); dot.setAttribute("fill", k.color);
      svg.appendChild(dot);
      // end label exactly at the line end
      var cx = W - PADR + 13;
      var chip = document.createElementNS(NS, "circle");
      chip.setAttribute("cx", cx); chip.setAttribute("cy", cy0);
      chip.setAttribute("r", 9); chip.setAttribute("fill", k.color);
      svg.appendChild(chip);
      var gi = document.createElementNS(NS, "g");
      gi.setAttribute("transform", "translate(" + (cx - 7.5) + "," + (cy0 - 7.5) + ") scale(0.625)");
      var ip = document.createElementNS(NS, "path");
      ip.setAttribute("d", ICON_PATH[k.id] || ICON_PATH.total);
      ip.setAttribute("fill", "#fff");
      gi.appendChild(ip);
      svg.appendChild(gi);
      txt(cx + 14, cy0 - 1, "start", 13, k.color, "700", n(lastVal));
      txt(cx + 14, cy0 + 12, "start", 10, k.color, null, k.label);
      // row divider
      if (ki < keys.length - 1) {
        var hr = document.createElementNS(NS, "line");
        hr.setAttribute("x1", 0); hr.setAttribute("x2", W);
        hr.setAttribute("y1", RH - 0.5); hr.setAttribute("y2", RH - 0.5);
        hr.setAttribute("stroke", "rgba(0,0,0,.06)");
        svg.appendChild(hr);
      }
      wrap.appendChild(svg);
    });
    // shared x-axis under the last row
    var ax = document.createElementNS(NS, "svg");
    ax.setAttribute("viewBox", "0 0 " + W + " 16");
    ax.setAttribute("width", "100%");
    function atxt(x, anchor, str) {
      var t = document.createElementNS(NS, "text");
      t.setAttribute("x", x); t.setAttribute("y", 12);
      t.setAttribute("text-anchor", anchor);
      t.setAttribute("font-size", 11);
      t.setAttribute("fill", "rgba(0,0,0,.55)");
      t.textContent = str;
      ax.appendChild(t);
    }
    atxt(PADL, "start", fmtTime(points[0].t));
    atxt(W - PADR, "end", fmtTime(points[points.length - 1].t));
    wrap.appendChild(ax);
    return wrap;
  }

  function legend(keys) {
    var l = el("div", "a-legend a-legend-lg");
    keys.forEach(function (k) {
      var it = el("span", "a-legend-i");
      var chip = el("span", "a-legend-chip");
      chip.style.background = k.color;
      chip.style.color = "#fff";
      chip.innerHTML = ICONS[k.id === "total" ? "home" : k.id];
      it.appendChild(chip);
      var name = el("b", null, k.label);
      name.style.color = k.color;
      it.appendChild(name);
      l.appendChild(it);
    });
    return l;
  }

  function loaded() { return PLATFORMS.filter(function (p) { return data[p.id]; }); }

  function statCard(items) {
    var grid = el("div", "a-stats2");
    items.forEach(function (it) {
      var box = document.createElement("div");
      box.appendChild(el("b", null, it[0]));
      box.appendChild(el("small", null, it[1]));
      grid.appendChild(box);
    });
    return grid;
  }

  function overview(main) {
    var plats = loaded();
    var total = plats.reduce(function (a, p) { return a + sum(data[p.id]); }, 0);
    var allVideos = plats.reduce(function (a, p) { return a + data[p.id].videos.length; }, 0);
    var allLikes = plats.reduce(function (a, p) {
      return a + data[p.id].videos.reduce(function (x, v) { return x + (v.likes || 0); }, 0);
    }, 0);

    var hero = el("section", "a-hero");
    hero.appendChild(el("p", "a-hero-l", "إجمالي المشاهدات"));
    var hn = el("p", "a-hero-n", n(total)); hn.setAttribute("data-live", "total"); hn.setAttribute("data-val", total); hero.appendChild(hn);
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
      t.appendChild(iconSpan(p.id, "a-tile-ic"));
      var tn = el("span", "a-tile-n", data[p.id] ? n(sum(data[p.id])) : "—"); if (data[p.id]) { tn.setAttribute("data-live", p.id); tn.setAttribute("data-val", sum(data[p.id])); } t.appendChild(tn);
      t.appendChild(el("span", "a-tile-l", p.name));
      var sharePct = data[p.id] && total ? Math.round((sum(data[p.id]) / total) * 100) + "% · " : "";
      t.appendChild(el("span", "a-tile-s", data[p.id] ? sharePct + data[p.id].videos.length + " فيديو" : "لسه بيحمّل"));
      tiles.appendChild(t);
    });
    main.appendChild(tiles);
    if (data.tiktok && data.tiktok.updated) {
      var tiktokAge = (Date.now() - new Date(data.tiktok.updated).getTime()) / 60000;
      var ageNote = el("p", "a-snapshot" + (tiktokAge > 60 ? " is-stale" : ""), "تيك توك: " + snapshotLabel(data.tiktok.updated));
      ageNote.setAttribute("data-tiktok-snapshot", "true");
      main.appendChild(ageNote);
    }

    milestoneCard(main);

    // time-series chart
    var pts = histPoints();
    var chartCard = el("section", "a-card");
    chartCard.appendChild(el("h2", null, "المشاهدات مع الوقت"));
    var keys = [{ id: "total", label: "الإجمالي", color: "#0f766e", width: 3.4 }]
      .concat(PLATFORMS.map(function (p) { return { id: p.id, label: p.name, color: p.color, width: 2.8 }; }));
    chartCard.appendChild(multiChart(pts, keys));
    chartCard.appendChild(legend(keys));
    main.appendChild(chartCard);

    // statistics
    var gained = "—", pace = "—";
    if (pts.length >= 2) {
      var today = new Date(); today.setHours(0, 0, 0, 0);
      var firstToday = pts.filter(function (p) { return new Date(p.t) >= today; })[0];
      var lastP = pts[pts.length - 1];
      if (firstToday && lastP.total !== undefined) gained = "+" + n(Math.max(0, lastP.total - firstToday.total));
      var hours = (new Date(lastP.t) - new Date(pts[0].t)) / 3600000;
      if (hours >= 1 && lastP.total !== undefined) pace = "+" + n(Math.round((lastP.total - pts[0].total) / hours)) + "/ساعة";
    }
    var follows = plats.reduce(function (a, p) {
      var d = data[p.id];
      return a + (d.followers || 0) + (d.subscribers || 0);
    }, 0);
    var statsCard = el("section", "a-card");
    statsCard.appendChild(el("h2", null, "إحصائيات"));
    statsCard.appendChild(statCard([
      [gained, "مشاهدات النهارده"],
      [pace, "متوسط النمو"],
      [n(allLikes), "إجمالي الإعجابات"],
      [follows ? n(follows) : "—", "متابع ومشترك"]
    ]));
    main.appendChild(statsCard);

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
        var sub = el("small", null, (owner ? owner.name : "") + " · " + fmtDate(v.published));
        mid.appendChild(sub);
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
    var ic = el("p", "a-hero-ic");
    ic.innerHTML = ICONS[p.id];
    hero.appendChild(ic);
    hero.appendChild(el("p", "a-hero-l", p.name + " · ⁦" + p.handle + "⁩"));
    var hn2 = el("p", "a-hero-n", n(s)); hn2.setAttribute("data-live", "p-" + p.id); hn2.setAttribute("data-val", s); hero.appendChild(hn2);
    hero.appendChild(el("p", "a-hero-s", "مشاهدة"));
    main.appendChild(hero);
    if (p.id === "tiktok" && d.updated) {
      var tiktokAge = (Date.now() - new Date(d.updated).getTime()) / 60000;
      var ageNote = el("p", "a-snapshot" + (tiktokAge > 60 ? " is-stale" : ""), "أرقام تيك توك · " + snapshotLabel(d.updated));
      ageNote.setAttribute("data-tiktok-snapshot", "true");
      main.appendChild(ageNote);
    }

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
    else if (d.subscribers !== undefined && d.subscribers !== null) stats.appendChild(stat(n(d.subscribers), "مشترك"));
    else stats.appendChild(stat(n(likes), "إعجاب"));
    main.appendChild(stats);

    // per-platform time chart
    var pts = histPoints();
    var chartCard = el("section", "a-card");
    chartCard.appendChild(el("h2", null, p.name + " مع الوقت"));
    chartCard.appendChild(lineChart(pts, [{ id: p.id, label: p.name, color: p.color, width: 3.2 }]));
    main.appendChild(chartCard);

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

  /* ---- v2 upgrades: followers growth, ranking, comparison, milestones, projection ---- */
  var MILESTONES = [1000, 5000, 10000, 50000, 100000];
  var GOALS = [{ id: "tiktok", key: "tiktok_followers", goal: 100000, label: "متابعين تيك توك" },
               { id: "youtube", key: "youtube_subscribers", goal: 100000, label: "مشتركين يوتيوب" },
               { id: "facebook", key: "facebook_followers", goal: 100000, label: "متابعين فيسبوك" }];

  function allVids() {
    var out = [];
    loaded().forEach(function (p) { data[p.id].videos.forEach(function (v) { out.push({ v: v, p: p }); }); });
    return out;
  }

  /* ---- live feel: count animation, arrows, ticking "updated" ---- */
  function applyLive() {
    document.querySelectorAll("[data-live]").forEach(function (e) {
      var k = e.getAttribute("data-live"), v = Number(e.getAttribute("data-val"));
      var old = prevVals[k];
      prevVals[k] = v;
      if (old === undefined || old === v) return;
      var diff = v - old, t0 = performance.now(), dur = 1000;
      var arrow = el("span", "a-arrow " + (diff > 0 ? "up" : "down"), (diff > 0 ? "▲ +" : "▼ ") + n(diff));
      e.appendChild(arrow);
      e.classList.add(diff > 0 ? "flash-up" : "flash-down");
      var textNode = e.firstChild;
      (function step(now) {
        var f = Math.min(1, (now - t0) / dur);
        textNode.nodeValue = n(Math.round(old + diff * f));
        if (f < 1) requestAnimationFrame(step);
      })(t0);
      setTimeout(function () { e.classList.remove("flash-up", "flash-down"); }, 1500);
      setTimeout(function () { if (arrow.parentNode) arrow.parentNode.removeChild(arrow); }, 8000);
    });
  }
  function tickSub() {
    var sub = document.getElementById("head-sub");
    if (!sub || !lastLoad) return;
    var s = Math.max(0, Math.round((Date.now() - lastLoad.getTime()) / 1000));
    sub.innerHTML = '<i class="a-live"></i>مباشر · اتحدّث من ' + s + ' ثانية';
  }
  function cumulativeCard(main) {
    var all = allVids().filter(function (x) { return validDate(x.v.published); });
    if (!all.length) return;
    var days = {};
    all.forEach(function (x) {
      if (new Date(x.v.published) > new Date(Date.now() + 86400000)) return;
      var d = new Date(x.v.published); var k = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
      days[k] = days[k] || { day: d.getDate(), views: 0, k: k };
      days[k].views += x.v.views || 0;
    });
    var arr = Object.keys(days).map(function (k) { return days[k]; }).sort(function (a, b) { return a.k - b.k; });
    var run = 0;
    var cum = arr.map(function (d) { run += d.views; return { day: d.day, views: run }; });
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "من أول يوم: تراكم المشاهدات (تقدير)"));
    card.appendChild(columns(cum, "#0f766e"));
    card.appendChild(el("p", "a-note", "تقدير مش قراءة حقيقية: بنحسب مشاهدات كل فيديو الحالية على يوم نشره، فالأرقام القديمة أقل من اللي كانت وقتها فعلا لو الفيديو لسه بياخد مشاهدات. بدأ الحساب " + fmtDate(all.map(function (x) { return x.v.published; }).sort()[0]) + ". السجل الحقيقي دقيقة بدقيقة بدأ ٣٠ نوفمبر."));
    main.appendChild(card);
  }

  function milestoneCard(main) {
    var seen = {};
    try { seen = JSON.parse(localStorage.getItem("radar_ms") || "{}"); } catch (e) {}
    var first = !Object.keys(seen).length;
    var hits = [];
    allVids().forEach(function (x) {
      var key = x.p.id + ":" + (x.v.id || x.v.title);
      var got = 0;
      MILESTONES.forEach(function (m) { if ((x.v.views || 0) >= m) got = m; });
      if (got && (seen[key] || 0) < got) hits.push({ x: x, m: got, key: key });
      if (got) seen[key] = Math.max(seen[key] || 0, got);
    });
    try { localStorage.setItem("radar_ms", JSON.stringify(seen)); } catch (e) {}
    var card = el("section", "a-card a-alert");
    card.appendChild(el("h2", null, "🔔 تنبيهات الإنجازات"));
    var fresh = first ? [] : hits;
    if (fresh.length) {
      fresh.forEach(function (h) {
        card.appendChild(el("p", "a-alert-new", "🎉 «" + h.x.v.title + "» على " + h.x.p.name + " عدّى " + n(h.m) + " مشاهدة!"));
      });
    } else {
      card.appendChild(el("p", "a-note", "مفيش إنجاز جديد من آخر زيارة. التنبيه بيظهر هنا أول ما فيديو يعدّي ١٠٠٠ أو ٥٠٠٠ أو ١٠٠٠٠ مشاهدة."));
    }
    var reached = allVids().filter(function (x) { return (x.v.views || 0) >= 1000; })
      .sort(function (a, b) { return b.v.views - a.v.views; });
    if (reached.length) {
      card.appendChild(el("h3", null, "فيديوهات عدّت ١٠٠٠ مشاهدة (" + reached.length + ")"));
      reached.slice(0, 6).forEach(function (x) {
        card.appendChild(el("div", "a-dayrow", "") ).innerHTML = "";
        var r = card.lastChild;
        r.appendChild(el("span", null, "«" + x.v.title + "» · " + x.p.name));
        r.appendChild(el("span", null, n(x.v.views)));
      });
    }
    var next = allVids().map(function (x) {
      var m = MILESTONES.filter(function (k) { return k > (x.v.views || 0); })[0];
      return { x: x, m: m, left: m ? m - x.v.views : Infinity };
    }).filter(function (o) { return o.m; }).sort(function (a, b) { return a.left - b.left; })[0];
    if (next) card.appendChild(el("p", "a-note", "أقرب إنجاز: «" + next.x.v.title + "» ناقصه " + n(next.left) + " مشاهدة ويوصل " + n(next.m) + "."));
    main.appendChild(card);
  }

  function comparisonCard(main) {
    var plats = loaded();
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "مقارنة المنصات"));
    var rows = [
      ["المشاهدات", function (p) { return sum(data[p.id]); }],
      ["عدد الفيديوهات", function (p) { return data[p.id].videos.length; }],
      ["متوسط الفيديو", function (p) { var c = data[p.id].videos.length; return c ? Math.round(sum(data[p.id]) / c) : 0; }],
      ["أعلى فيديو", function (p) { return data[p.id].videos.reduce(function (a, v) { return Math.max(a, v.views || 0); }, 0); }],
      ["الإعجابات", function (p) { return data[p.id].videos.reduce(function (a, v) { return a + (v.likes || 0); }, 0); }],
      ["متابعين / مشتركين", function (p) { return (data[p.id].followers || 0) + (data[p.id].subscribers || 0); }]
    ];
    rows.forEach(function (r) {
      card.appendChild(el("h3", null, r[0]));
      var vals = plats.map(function (p) { return r[1](p); });
      var max = Math.max.apply(null, vals.concat([1]));
      plats.forEach(function (p, i) {
        var line = el("div", "a-cmp");
        var chip = el("span", "a-chipic"); chip.style.background = p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[p.id];
        line.appendChild(chip);
        var bar = el("span", "a-cmp-bar"); var f = document.createElement("i");
        f.style.width = Math.max(3, vals[i] / max * 100) + "%"; f.style.background = p.color;
        bar.appendChild(f); line.appendChild(bar);
        line.appendChild(el("b", null, vals[i] ? n(vals[i]) : "—"));
        card.appendChild(line);
      });
    });
    main.appendChild(card);
  }

  function rankingCard(main) {
    var list = allVids().sort(function (a, b) { return b.v.views - a.v.views; });
    var total = list.reduce(function (a, x) { return a + (x.v.views || 0); }, 0);
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "كل الفيديوهات حسب المشاهدات (" + list.length + ")"));
    list.forEach(function (x, i) {
      var row = el("div", "a-row");
      row.appendChild(el("span", "a-rank", String(i + 1)));
      var chip = el("span", "a-chipic"); chip.style.background = x.p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[x.p.id];
      row.appendChild(chip);
      var mid = el("span", "a-row-m"); mid.appendChild(el("b", null, x.v.title));
      mid.appendChild(el("small", null, x.p.name + " · " + fmtDate(x.v.published)));
      row.appendChild(mid);
      var num = el("span", "a-row-n2"); num.appendChild(el("b", null, n(x.v.views)));
      num.appendChild(el("small", null, (total ? Math.round(x.v.views / total * 100) : 0) + "%"));
      row.appendChild(num);
      card.appendChild(row);
    });
    main.appendChild(card);
  }

  function followerDaily(key) {
    var byDay = {};
    var bfk = { tiktok_followers: "tiktok", youtube_subscribers: "youtube" }[key];
    var extra = ((backfill && backfill.followers && backfill.followers[bfk]) || []).map(function (b) { var o = { t: b.t }; o[key] = b.v; return o; });
    extra.concat(histPoints()).forEach(function (p) {
      if (p[key] === undefined) return;
      var d = new Date(p.t);
      var k = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
      byDay[k] = { day: d.getDate(), t: d.getTime(), last: p[key], first: byDay[k] ? byDay[k].first : p[key] };
    });
    var arr = Object.keys(byDay).map(function (k) { return byDay[k]; }).sort(function (a, b) { return a.t - b.t; });
    return arr.map(function (d, i) { return { day: d.day, views: i ? Math.max(0, d.last - arr[i - 1].last) : Math.max(0, d.last - d.first), last: d.last }; });
  }

  function growthCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "نمو المتابعين يوم بيوم"));
    var any = false;
    GOALS.forEach(function (g) {
      var days = followerDaily(g.key);
      if (!days.length) return;
      any = true;
      var p = PLATFORMS.filter(function (x) { return x.id === g.id; })[0];
      card.appendChild(el("h3", null, g.label + " (دلوقتي " + n(days[days.length - 1].last) + ")"));
      card.appendChild(columns(days.map(function (d) { return { day: d.day, views: d.views }; }), p.color));
    });
    if (!any) card.appendChild(el("p", "a-note", "بنبدأ نسجّل المتابعين دلوقتي. الرسم هيظهر بعد أول تحديث جديد."));
    else card.appendChild(el("p", "a-note", "الرقم فوق كل عمود = متابعين جداد في اليوم ده. أول يوم بيتحسب من أول تسجيل بس. فيسبوك مفيهوش عدد متابعين في البيانات."));
    main.appendChild(card);
  }

  function projectionCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "إمتى توصل هدفك؟ (توقّع)"));
    GOALS.forEach(function (g) {
      var pts = histPoints().filter(function (p) { return p[g.key] !== undefined; });
      var bf = (backfill && backfill.followers && backfill.followers[g.id]) || [];
      var bp = bf.map(function (b) { var o = { t: b.t }; o[g.key] = b.v; return o; });
      var cur = data[g.id] ? (data[g.id].followers || data[g.id].subscribers || 0) : 0;
      if (cur && data[g.id] && data[g.id].updated) { var co = { t: data[g.id].updated }; co[g.key] = cur; pts = pts.concat([co]); }
      pts = bp.concat(pts).sort(function (x, y) { return new Date(x.t) - new Date(y.t); });
      var line = el("div", "a-tip"); line.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      var msg = g.label + ": " + n(cur) + " من " + n(g.goal) + " (" + (cur / g.goal * 100).toFixed(2) + "%). ";
      var rate = null;
      if (pts.length >= 2) {
        var hrs = (new Date(pts[pts.length - 1].t) - new Date(pts[0].t)) / 3600000;
        if (hrs >= 24) rate = (pts[pts.length - 1][g.key] - pts[0][g.key]) / hrs * 24;
      }
      if (rate === null) msg += "التوقّع متأجّل لحد ما يتجمّع يوم كامل من القراءات (عشان ما نطلعش تاريخ من عينة قصيرة).";
      else if (bp.length && rate > 0) { msg += "(معدل من قراءة قديمة حقيقية + الرقم الحالي، عينة قصيرة فالتوقع تقريبي جدا) "; if (true) { var days0 = (g.goal - cur) / rate; var dt0 = new Date(Date.now() + days0 * 86400000); msg += "بمعدل " + rate.toFixed(1) + " متابع/يوم هتوصل تقريبا " + (days0 > 3650 ? "بعد أكتر من ١٠ سنين" : fmtDate(dt0.toISOString()) + " " + dt0.getFullYear() + " (بعد " + Math.round(days0) + " يوم)") + "."; } }
      else if (rate <= 0) msg += "المعدل الحالي صفر، مفيش توقّع لسه.";
      else {
        var days = (g.goal - cur) / rate;
        var dt = new Date(Date.now() + days * 86400000);
        msg += "بمعدل " + rate.toFixed(1) + " متابع/يوم هتوصل تقريبا " + (days > 3650 ? "بعد أكتر من ١٠ سنين" : fmtDate(dt.toISOString()) + " " + dt.getFullYear() + " (بعد " + Math.round(days) + " يوم)") + ".";
      }
      b.textContent = msg + " ";
      b.appendChild(el("span", "a-tag", "توقّع بسيط"));
      line.appendChild(b); card.appendChild(line);
    });
    card.appendChild(el("p", "a-note", "توقّع خطي من المعدل الحالي، مش وعد. بيتغيّر مع أي فيديو ينفجر."));
    main.appendChild(card);
  }

  /* ---- insights tab: heatmap, same story, title style, per-clip curves ---- */
  function validVids() {
    return allVids().filter(function (x) {
      return validDate(x.v.published) && new Date(x.v.published) <= new Date(Date.now() + 86400000);
    });
  }
  function bandIdx(h) { return h < 6 ? 0 : h < 12 ? 1 : h < 17 ? 2 : 3; }
  var BANDS = ["الفجر", "الصبح", "الضهر", "بالليل"];
  var WEEK = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
  function insTag(card, txt) { card.appendChild(el("span", "a-tag", txt)); }

  function heatmapCard(main) {
    var vs = validVids();
    var cells = {};
    vs.forEach(function (x) {
      var d = new Date(x.v.published), k = d.getDay() + "-" + bandIdx(d.getHours());
      cells[k] = cells[k] || { n: 0, s: 0 };
      cells[k].n++; cells[k].s += x.v.views || 0;
    });
    var best = null, max = 1;
    Object.keys(cells).forEach(function (k) { var a = cells[k].s / cells[k].n; cells[k].a = a; if (a > max) max = a; if (!best || a > cells[best].a) best = k; });
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "أحسن ساعة للنشر (خريطة حرارية) "));
    insTag(card.firstChild, "مؤشر أولي");
    var grid = el("div", "a-heat");
    grid.appendChild(el("span", "a-heat-h", ""));
    BANDS.forEach(function (b) { grid.appendChild(el("span", "a-heat-h", b)); });
    WEEK.forEach(function (w, di) {
      grid.appendChild(el("span", "a-heat-h", w));
      BANDS.forEach(function (b, bi) {
        var c = cells[di + "-" + bi];
        var cell = el("span", "a-heat-c" + (best === di + "-" + bi ? " best" : ""));
        if (c) {
          cell.style.background = "rgba(15,118,110," + (0.12 + 0.78 * c.a / max).toFixed(2) + ")";
          cell.style.color = c.a / max > 0.5 ? "#fff" : "#134e4a";
          cell.appendChild(el("b", null, n(Math.round(c.a))));
          cell.appendChild(el("small", null, c.n + " فيديو"));
        } else cell.textContent = "—";
        grid.appendChild(cell);
      });
    });
    card.appendChild(grid);
    if (best) {
      var p = best.split("-");
      card.appendChild(el("p", "a-tip-line", "الأعلى متوسط: " + WEEK[p[0]] + " " + BANDS[p[1]] + " (" + n(Math.round(cells[best].a)) + " مشاهدة للفيديو، من " + cells[best].n + " فيديو)."));
    }
    card.appendChild(el("p", "a-note", "الخانة الفاضية = ما نزلش فيها فيديو لسه. العينة صغيرة (" + vs.length + " فيديو) والفيديوهات الأقدم أخدت وقت أطول تجمع مشاهدات، فالنتيجة مؤشر مش حكم. لما تتجمّع لقطات أول ٢٤ ساعة لكل فيديو هنحسبها بيها."));
    main.appendChild(card);
  }

  var PART_WORDS = { "الأول": 1, "الاول": 1, "الثاني": 2, "الثانى": 2, "التاني": 2, "الثالث": 3, "التالت": 3, "الرابع": 4, "الخامس": 5, "السادس": 6 };
  function storyKey(title) {
    var t = (title || "").replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 1632); });
    var m = t.match(/^\s*([\u0621-\u064A]+)[^\u0621-\u064A0-9]*(?:الجزء|جزء)\s*([0-9]+|[\u0621-\u064A]+)/);
    if (m) {
      var part = /^[0-9]+$/.test(m[2]) ? Number(m[2]) : PART_WORDS[m[2]];
      if (part) return { key: m[1] + "|" + part, name: m[1] + " · جزء " + part };
    }
    var plain = t.replace(/#\S+/g, "").replace(/[^\u0621-\u064A ]/g, "").trim().replace(/\s+/g, " ").slice(0, 14);
    return plain.length >= 6 ? { key: "t|" + plain, name: t.replace(/#\S+/g, "").replace(/\.{2,}.*$/, "").replace(/\s*created by.*$/i, "").trim().slice(0, 36) } : null;
  }

  function sameStoryCard(main) {
    var groups = {};
    validVids().forEach(function (x) {
      var k = storyKey(x.v.title);
      if (!k) return;
      var g = groups[k.key] = groups[k.key] || { name: k.name, by: {} };
      var cur = g.by[x.p.id];
      if (!cur || (x.v.views || 0) > cur.views) g.by[x.p.id] = { views: x.v.views || 0 };
    });
    var list = Object.keys(groups).map(function (k) { return groups[k]; })
      .filter(function (g) { return Object.keys(g.by).length >= 2; })
      .sort(function (a, b) {
        function t(g) { return Object.keys(g.by).reduce(function (s, p) { return s + g.by[p].views; }, 0); }
        return t(b) - t(a);
      });
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "نفس الحكاية على المنصات "));
    insTag(card.firstChild, "مطابقة بالعنوان");
    if (!list.length) card.appendChild(el("p", "a-note", "مفيش حكايات منشورة على أكتر من منصة لسه."));
    list.forEach(function (g) {
      var vals = Object.keys(g.by).map(function (p) { return g.by[p].views; });
      var mx = Math.max.apply(null, vals);
      card.appendChild(el("h3", null, g.name));
      PLATFORMS.forEach(function (p) {
        var c = g.by[p.id];
        var line = el("div", "a-cmp");
        var chip = el("span", "a-chipic"); chip.style.background = p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[p.id];
        line.appendChild(chip);
        var bar = el("span", "a-cmp-bar"); var f = document.createElement("i");
        f.style.width = c ? Math.max(3, c.views / mx * 100) + "%" : "0%"; f.style.background = p.color;
        bar.appendChild(f); line.appendChild(bar);
        line.appendChild(el("b", null, c ? n(c.views) + (c.views === mx ? " 👑" : "") : "مش منشور"));
        card.appendChild(line);
      });
    });
    card.appendChild(el("p", "a-note", "بنطابق الأجزاء بالاسم ورقم الجزء، والفيديوهات الفردية بأول كلمات العنوان. لو في حكاية مش ظاهرة فهي غالبا عنوانها مختلف بين المنصات."));
    main.appendChild(card);
  }

  function styleCard(main) {
    var vs = validVids();
    var tags = [
      ["سؤال في العنوان", function (t) { return /[؟?]/.test(t); }],
      ["جزء من سلسلة", function (t) { return /(الجزء|جزء)/.test(t); }],
      ["فيه إيموجي", function (t) { return /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(t); }],
      ["عنوان قصير (٤ كلمات أو أقل)", function (t) { return t.replace(/#\S+/g, "").trim().split(/\s+/).length <= 4; }],
      ["علامة تعجب أو نقط", function (t) { return /[!]|\.\.\./.test(t); }]
    ];
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "أسلوب العنوان اللي بيكسب "));
    insTag(card.firstChild, "مؤشر أولي");
    function avg(arr) { return arr.length ? arr.reduce(function (s, x) { return s + (x.v.views || 0); }, 0) / arr.length : 0; }
    var rows = tags.map(function (tg) {
      var w = vs.filter(function (x) { return tg[1](x.v.title || ""); }), wo = vs.filter(function (x) { return !tg[1](x.v.title || ""); });
      return { name: tg[0], w: w, wo: wo, aw: avg(w), awo: avg(wo) };
    }).filter(function (r) { return r.w.length >= 2 && r.wo.length >= 2; })
      .sort(function (a, b) { return (b.aw - b.awo) - (a.aw - a.awo); });
    rows.forEach(function (r) {
      var mx = Math.max(r.aw, r.awo, 1);
      card.appendChild(el("h3", null, r.name + (r.aw > r.awo ? " ✅" : "")));
      [["بيه", r.aw, r.w.length, "#0f766e"], ["من غيره", r.awo, r.wo.length, "#94a3b8"]].forEach(function (z) {
        var line = el("div", "a-cmp");
        line.appendChild(el("small", "a-cmp-l", z[0] + " (" + z[2] + ")"));
        var bar = el("span", "a-cmp-bar"); var f = document.createElement("i");
        f.style.width = Math.max(3, z[1] / mx * 100) + "%"; f.style.background = z[3]; bar.appendChild(f);
        line.appendChild(bar); line.appendChild(el("b", null, n(Math.round(z[1]))));
        card.appendChild(line);
      });
    });
    card.appendChild(el("p", "a-note", "متوسط المشاهدات للفيديو بالأسلوب ده ومن غيره. بنعرض بس الأساليب اللي ظهرت في فيديوهين على الأقل من الناحيتين. ممكن يكون السبب المنصة أو وقت النشر مش العنوان نفسه، فاعتبرها فكرة تجرّبها مش قاعدة."));
    main.appendChild(card);
  }

  function curvesCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "منحنى نمو كل فيديو "));
    insTag(card.firstChild, "بدأ التسجيل ٣٠ نوفمبر");
    var list = [];
    if (vhist && vhist.videos) {
      Object.keys(vhist.videos).forEach(function (k) {
        var e = vhist.videos[k], p = k.split(":")[0];
        if (e.pts.length >= 2 && new Date(e.published) <= new Date(Date.now() + 86400000)) {
          list.push({ e: e, plat: PLATFORMS.filter(function (x) { return x.id === p; })[0], gain: e.pts[e.pts.length - 1][1] - e.pts[0][1] });
        }
      });
    }
    list.sort(function (a, b) { return b.gain - a.gain; });
    if (!list.length) {
      card.appendChild(el("p", "a-note", "بدأنا نسجّل مشاهدات كل فيديو لوحده. المنحنيات هتظهر هنا أول ما أرقام الفيديوهات تتغيّر في تحديثين متتاليين (كل حوالي ١٥ دقيقة). مفيش بيانات قديمة نقدر نرجّعها."));
      main.appendChild(card); return;
    }
    list.slice(0, 8).forEach(function (o) {
      var pts = o.e.pts, W = 340, H = 56, P = 8;
      var t0 = pts[0][0], t1 = pts[pts.length - 1][0];
      var vmin = pts[0][1], vmax = pts[pts.length - 1][1];
      if (vmax === vmin) vmax = vmin + 1;
      var xs = pts.map(function (q) { return 30 + (t1 === t0 ? 0 : (q[0] - t0) / (t1 - t0)) * (W - 100); });
      var ys = pts.map(function (q) { return P + (1 - (q[1] - vmin) / (vmax - vmin)) * (H - 2 * P); });
      var row = el("div", "a-curve");
      var head = el("div", "a-curve-h");
      var chip = el("span", "a-chipic"); chip.style.background = o.plat.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[o.plat.id];
      head.appendChild(chip); head.appendChild(el("b", null, o.e.title)); head.appendChild(el("small", null, "+" + n(o.gain) + " من أول تسجيل"));
      row.appendChild(head);
      var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("width", "100%"); svg.setAttribute("dir", "ltr");
      var path = document.createElementNS(NS, "path");
      path.setAttribute("d", smoothPath(xs, ys)); path.setAttribute("fill", "none"); path.setAttribute("stroke", o.plat.color);
      path.setAttribute("stroke-width", "3"); path.setAttribute("stroke-linecap", "round"); svg.appendChild(path);
      var dot = document.createElementNS(NS, "circle"); dot.setAttribute("cx", xs[xs.length - 1]); dot.setAttribute("cy", ys[ys.length - 1]); dot.setAttribute("r", 4); dot.setAttribute("fill", o.plat.color); svg.appendChild(dot);
      var tx = document.createElementNS(NS, "text"); tx.setAttribute("x", W - 4); tx.setAttribute("y", H / 2 + 4); tx.setAttribute("text-anchor", "end"); tx.setAttribute("font-size", "13"); tx.setAttribute("font-weight", "700"); tx.setAttribute("fill", o.plat.color); tx.textContent = n(pts[pts.length - 1][1]); svg.appendChild(tx);
      row.appendChild(svg); card.appendChild(row);
    });
    card.appendChild(el("p", "a-note", "كل منحنى بيبدأ من أول لقطة سجّلناها (مش من وقت النشر)، وبمقياسه الخاص عشان شكل النمو يبان. الأعلى زيادة فوق."));
    main.appendChild(card);
  }

  /* ---- 7 extra insight cards ---- */
  var NS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) { var e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function deltas() {
    var pts = histPoints(), out = [];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], t = new Date(b.t);
      PLATFORMS.forEach(function (p) {
        if (a[p.id] === undefined || b[p.id] === undefined) return;
        var d = b[p.id] - a[p.id];
        if (d > 0) out.push({ t: t, p: p.id, d: d });
      });
    }
    return out;
  }
  function dayKey(d) { return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }

  function calendarCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "تقويم المشاهدات اليومية "));
    insTag(card.firstChild, "من أول 30 نوفمبر");
    var byD = {}, ds = deltas();
    ds.forEach(function (x) { var k = dayKey(x.t); byD[k] = (byD[k] || 0) + x.d; });
    var mx = 1; Object.keys(byD).forEach(function (k) { if (byD[k] > mx) mx = byD[k]; });
    var grid = el("div", "a-cal");
    var today = new Date(); today.setHours(0, 0, 0, 0);
    for (var i = 27; i >= 0; i--) {
      var d = new Date(today); d.setDate(d.getDate() - i);
      var v = byD[dayKey(d)];
      var c = el("span", "a-cal-c");
      c.appendChild(el("small", null, String(d.getDate())));
      if (v) { c.style.background = "rgba(15,118,110," + (0.15 + 0.75 * v / mx).toFixed(2) + ")"; c.style.color = v / mx > .5 ? "#fff" : "#134e4a"; c.appendChild(el("b", null, compact(v))); }
      grid.appendChild(c);
    }
    card.appendChild(grid);
    card.appendChild(el("p", "a-note", "كل مربع يوم، واللون = المشاهدات اللي اتضافت فيه على المنصات التلاتة. المربع الفاضي = مفيش قراءات للأيام دي لسه (التسجيل بدأ 30 نوفمبر، واليوم الأول ناقص)."));
    main.appendChild(card);
  }

  function funnelCard(main) {
    var groups = {};
    validVids().forEach(function (x) {
      var m = (x.v.title || "").replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 1632); }).match(/^\s*([\u0621-\u064A]+)[^\u0621-\u064A0-9]*(?:الجزء|جزء)\s*([0-9]+|[\u0621-\u064A]+)/);
      if (!m) return;
      var part = /^[0-9]+$/.test(m[2]) ? Number(m[2]) : PART_WORDS[m[2]];
      if (!part) return;
      var g = groups[m[1]] = groups[m[1]] || {};
      var k = x.p.id + "|" + part;
      g[k] = Math.max(g[k] || 0, x.v.views || 0);
    });
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "قمع الأجزاء: الناس بتسيب عند أنهي جزء؟ "));
    insTag(card.firstChild, "مؤشر أولي");
    var shown = 0;
    Object.keys(groups).forEach(function (name) {
      PLATFORMS.forEach(function (p) {
        var parts = [];
        for (var i = 1; i <= 8; i++) if (groups[name][p.id + "|" + i] !== undefined) parts.push({ i: i, v: groups[name][p.id + "|" + i] });
        if (parts.length < 2) return;
        shown++;
        var mx = Math.max.apply(null, parts.map(function (x) { return x.v; })) || 1;
        card.appendChild(el("h3", null, name + " · " + p.name));
        var worst = null;
        parts.forEach(function (x, idx) {
          var line = el("div", "a-cmp");
          line.appendChild(el("span", "a-fl", "ج" + x.i));
          var bar = el("span", "a-cmp-bar"); var f = document.createElement("i");
          f.style.width = Math.max(3, x.v / mx * 100) + "%"; f.style.background = p.color; bar.appendChild(f); line.appendChild(bar);
          var drop = "";
          if (idx) { var pv = parts[idx - 1].v; if (pv > 0) { var ch = Math.round((x.v - pv) / pv * 100); drop = " (" + (ch > 0 ? "+" : "") + ch + "%)"; if (!worst || ch < worst.ch) worst = { ch: ch, i: x.i }; } }
          line.appendChild(el("b", null, n(x.v) + drop));
          card.appendChild(line);
        });
        if (worst && worst.ch < 0) card.appendChild(el("p", "a-tip-line", "أكبر نزول عند الجزء " + worst.i + " (" + worst.ch + "% عن اللي قبله)."));
      });
    });
    if (!shown) card.appendChild(el("p", "a-note", "مفيش مسلسل منشور بأجزاء كفاية لسه."));
    card.appendChild(el("p", "a-note", "الأجزاء الأحدث لسه بتجمع مشاهدات، فالنزول ممكن يكون وقت مش تسرّب. اقرأه كاتجاه."));
    main.appendChild(card);
  }

  function raceCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "سباق أول 24 ساعة "));
    insTag(card.firstChild, "مؤشر أولي");
    var rows = [];
    validVids().forEach(function (x) {
      var age = (Date.now() - new Date(x.v.published).getTime()) / 3600000;
      if (age < 0.5 || age > 24) return;
      rows.push({ x: x, age: age, rate: (x.v.views || 0) / age });
    });
    var old = validVids().filter(function (x) { return (Date.now() - new Date(x.v.published).getTime()) / 3600000 > 24; });
    var avg = old.length ? old.reduce(function (s, x) { return s + (x.v.views || 0); }, 0) / old.length : 0;
    rows.sort(function (a, b) { return b.rate - a.rate; });
    if (!rows.length) card.appendChild(el("p", "a-note", "مفيش فيديوهات عمرها أقل من 24 ساعة دلوقتي."));
    var mx = rows.length ? rows[0].rate : 1;
    rows.slice(0, 8).forEach(function (r) {
      var row = el("div", "a-row");
      var chip = el("span", "a-chipic"); chip.style.background = r.x.p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[r.x.p.id]; row.appendChild(chip);
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(r.x.v.title)));
      var bar = el("span", "a-cmp-bar"); var f = document.createElement("i"); f.style.width = Math.max(3, r.rate / mx * 100) + "%"; f.style.background = r.x.p.color; bar.appendChild(f); m.appendChild(bar);
      m.appendChild(el("small", null, "عمره " + (r.age < 1 ? Math.round(r.age * 60) + " دقيقة" : Math.round(r.age) + " ساعة") + " · " + n(r.x.v.views || 0) + " مشاهدة"));
      row.appendChild(m);
      row.appendChild(el("span", "a-row-n", n(Math.round(r.rate)) + "/س"));
      card.appendChild(row);
    });
    if (avg) card.appendChild(el("p", "a-tip-line", "متوسط الفيديو الأقدم من يوم: " + n(Math.round(avg)) + " مشاهدة إجمالا."));
    card.appendChild(el("p", "a-note", "السرعة = المشاهدات ÷ عمر الفيديو بالساعة (متوسط من أول النشر، مش لحظي). لما لقطات الساعة 1 و6 و24 تتجمع هنرسمها بدقة."));
    main.appendChild(card);
  }

  function donutCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "مين شايل النهارده؟ "));
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var tot = { tiktok: 0, youtube: 0, facebook: 0 };
    deltas().forEach(function (x) { if (x.t >= today) tot[x.p] += x.d; });
    var all = tot.tiktok + tot.youtube + tot.facebook;
    if (!all) { card.appendChild(el("p", "a-note", "لسه مفيش مشاهدات جديدة اتسجلت النهارده.")); main.appendChild(card); return; }
    var wrap = el("div", "a-donut");
    var svg = svgEl("svg", { viewBox: "0 0 120 120", width: "130", height: "130" });
    var C = 2 * Math.PI * 44, off = 0;
    PLATFORMS.forEach(function (p) {
      if (!tot[p.id]) return;
      var len = tot[p.id] / all * C;
      svg.appendChild(svgEl("circle", { cx: 60, cy: 60, r: 44, fill: "none", stroke: p.color, "stroke-width": 20, "stroke-dasharray": len + " " + (C - len), "stroke-dashoffset": -off, transform: "rotate(-90 60 60)" }));
      off += len;
    });
    var t = svgEl("text", { x: 60, y: 66, "text-anchor": "middle", "font-size": 16, "font-weight": 800 }); t.textContent = compact(all); svg.appendChild(t);
    wrap.appendChild(svg);
    var lg = el("div", "a-donut-l");
    PLATFORMS.forEach(function (p) {
      var l = el("div", "a-cmp"); var chip = el("span", "a-chipic"); chip.style.background = p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[p.id]; l.appendChild(chip);
      l.appendChild(el("b", null, Math.round(tot[p.id] / all * 100) + "% · +" + n(tot[p.id])));
      lg.appendChild(l);
    });
    wrap.appendChild(lg); card.appendChild(wrap);
    card.appendChild(el("p", "a-note", "حصة كل منصة من المشاهدات اللي اتضافت من أول النهارده (الفرق بين قراءات متتالية)."));
    main.appendChild(card);
  }

  var STOP = { "من": 1, "في": 1, "على": 1, "ده": 1, "دي": 1, "ال": 1, "مع": 1, "لما": 1, "ما": 1, "لا": 1, "هو": 1, "هي": 1, "إلى": 1, "الى": 1, "عن": 1, "يا": 1, "إنت": 1, "انت": 1, "اللي": 1, "كل": 1, "بس": 1, "لو": 1, "كان": 1, "الجزء": 1, "جزء": 1, "خارج": 1, "النمط": 1, "original": 1, "sound": 1 };
  function wordsCard(main) {
    var w = {};
    validVids().forEach(function (x) {
      var seen = {};
      cleanTitle(x.v.title).replace(/[^\u0621-\u064A ]/g, " ").split(/\s+/).forEach(function (t) {
        if (t.length < 3 || STOP[t] || seen[t]) return; seen[t] = 1;
        var o = w[t] = w[t] || { n: 0, s: 0 }; o.n++; o.s += x.v.views || 0;
      });
    });
    var list = Object.keys(w).filter(function (k) { return w[k].n >= 2; }).map(function (k) { return { k: k, n: w[k].n, a: w[k].s / w[k].n }; }).sort(function (a, b) { return b.a - a.a; }).slice(0, 24);
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "كلمات العناوين اللي بتجيب مشاهدات "));
    insTag(card.firstChild, "مؤشر أولي");
    if (!list.length) card.appendChild(el("p", "a-note", "مفيش كلمة اتكررت في عنوانين أو أكتر لسه."));
    var mx = list.length ? list[0].a : 1, cloud = el("div", "a-cloud");
    list.forEach(function (x) {
      var s = el("span", "a-word", x.k); s.style.fontSize = (12 + 14 * x.a / mx).toFixed(0) + "px";
      s.style.background = "rgba(124,58,237," + (0.08 + 0.3 * x.a / mx).toFixed(2) + ")";
      s.title = n(Math.round(x.a)) + " متوسط · " + x.n + " فيديو"; cloud.appendChild(s);
    });
    card.appendChild(cloud);
    if (list.length) card.appendChild(el("p", "a-tip-line", "الأعلى: «" + list[0].k + "» بمتوسط " + n(Math.round(list[0].a)) + " مشاهدة في " + list[0].n + " فيديو."));
    card.appendChild(el("p", "a-note", "حجم الكلمة = متوسط مشاهدات الفيديوهات اللي فيها. بنحسب بس الكلمات اللي ظهرت في عنوانين على الأقل، فالعينة صغيرة."));
    main.appendChild(card);
  }

  function ratioCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "مشاهدات لكل متابع "));
    var any = false;
    PLATFORMS.forEach(function (p) {
      var d = data[p.id]; if (!d) return;
      var f = d.followers || d.subscribers || 0;
      if (!f) return;
      any = true;
      var v = sum(d), r = v / f;
      var row = el("div", "a-row");
      var chip = el("span", "a-chipic"); chip.style.background = p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[p.id]; row.appendChild(chip);
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, p.name)); m.appendChild(el("small", null, n(v) + " مشاهدة ÷ " + (d.followers_approx ? "≈" : "") + n(f) + " متابع")); row.appendChild(m);
      row.appendChild(el("span", "a-row-n", r.toFixed(1) + "×"));
      card.appendChild(row);
    });
    if (!any) card.appendChild(el("p", "a-note", "لسه مفيش أرقام متابعين."));
    card.appendChild(el("p", "a-note", "الرقم العالي = الوصول أكبر بكتير من جمهورك (انتشار). الواطي = جمهورك هو اللي بيتفرج أغلب الوقت. رقم فيسبوك تقريبي (بيتقرّب لأقرب 100 من Business Suite). المشاهدات هنا هي مجموع الفيديوهات الظاهرة في الحساب."));
    main.appendChild(card);
  }

  function clockCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "ساعة اليوم: امتى بتيجي المشاهدات "));
    insTag(card.firstChild, "مؤشر أولي");
    var hr = []; for (var i = 0; i < 24; i++) hr.push(0);
    var span = {};
    deltas().forEach(function (x) { hr[x.t.getHours()] += x.d; span[dayKey(x.t)] = 1; });
    var mx = Math.max.apply(null, hr);
    if (!mx) { card.appendChild(el("p", "a-note", "لسه مفيش بيانات كفاية.")); main.appendChild(card); return; }
    var svg = svgEl("svg", { viewBox: "-110 -110 220 220", width: "240", height: "240", "class": "a-clock" });
    for (var h = 0; h < 24; h++) {
      var a0 = (h / 24) * 2 * Math.PI - Math.PI / 2, a1 = ((h + 0.9) / 24) * 2 * Math.PI - Math.PI / 2;
      var r0 = 26, r1 = 26 + 70 * hr[h] / mx;
      var pth = "M" + (r0 * Math.cos(a0)).toFixed(1) + " " + (r0 * Math.sin(a0)).toFixed(1) + "L" + (r1 * Math.cos(a0)).toFixed(1) + " " + (r1 * Math.sin(a0)).toFixed(1) + "A" + r1.toFixed(1) + " " + r1.toFixed(1) + " 0 0 1 " + (r1 * Math.cos(a1)).toFixed(1) + " " + (r1 * Math.sin(a1)).toFixed(1) + "L" + (r0 * Math.cos(a1)).toFixed(1) + " " + (r0 * Math.sin(a1)).toFixed(1) + "Z";
      svg.appendChild(svgEl("path", { d: pth, fill: hr[h] === mx ? "#ea580c" : "#0f766e", opacity: hr[h] ? 0.85 : 0.15 }));
    }
    [0, 6, 12, 18].forEach(function (h) {
      var a = (h / 24) * 2 * Math.PI - Math.PI / 2;
      var t = svgEl("text", { x: (102 * Math.cos(a)).toFixed(1), y: (102 * Math.sin(a) + 4).toFixed(1), "text-anchor": "middle", "font-size": 10, fill: "#666" }); t.textContent = h; svg.appendChild(t);
    });
    var wrap = el("div", "a-donut"); wrap.appendChild(svg); card.appendChild(wrap);
    var top = hr.indexOf(mx);
    card.appendChild(el("p", "a-tip-line", "أكتر ساعة وصلها مشاهدات لحد دلوقتي: " + top + ":00 (" + n(mx) + " مشاهدة)."));
    card.appendChild(el("p", "a-note", "كل شريحة ساعة بتوقيت القاهرة، وطولها = المشاهدات اللي اتسجلت فيها (على " + Object.keys(span).length + " يوم بس). كل ما الأيام تزيد النمط يبقى أوضح."));
    main.appendChild(card);
  }

  /* ---- engagement (uses likes/comments/shares/saves when a worker supplies them) ---- */
  function eng(v) {
    var f = ["likes", "comments", "shares", "saves"], tot = 0, has = false;
    if ((v.likes === undefined || v.likes === null) && v.reactions != null) { tot += v.reactions; has = true; }
    f.forEach(function (k) { if (v[k] !== undefined && v[k] !== null) { has = true; tot += v[k]; } });
    return has ? tot : null;
  }
  function engagementCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "التفاعل (إعجاب + تعليق + مشاركة + حفظ)"));
    var any = false;
    PLATFORMS.forEach(function (p) {
      var d = data[p.id]; if (!d) return;
      var tot = { likes: 0, comments: 0, shares: 0, saves: 0 }, seen = { likes: 0, comments: 0, shares: 0, saves: 0 };
      d.videos.forEach(function (v) { Object.keys(tot).forEach(function (k) { var val = (k === "likes" && (v.likes === undefined || v.likes === null)) ? v.reactions : v[k]; if (val !== undefined && val !== null) { tot[k] += val; seen[k]++; } }); });
      var parts = [["likes", "إعجاب"], ["comments", "تعليق"], ["shares", "مشاركة"], ["saves", "حفظ"]].filter(function (x) { return seen[x[0]]; });
      if (!parts.length) return;
      any = true;
      card.appendChild(el("h3", null, p.name));
      var line = el("p", "a-tip-line", parts.map(function (x) { return n(tot[x[0]]) + " " + x[1]; }).join(" · "));
      card.appendChild(line);
      var ranked = d.videos.filter(function (v) { return eng(v) !== null && (v.views || 0) >= 50; })
        .map(function (v) { return { v: v, r: eng(v) / v.views }; }).sort(function (a, b) { return b.r - a.r; });
      ranked.slice(0, 3).forEach(function (x) {
        var row = el("div", "a-row");
        var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(x.v.title)));
        m.appendChild(el("small", null, n(x.v.views) + " مشاهدة · " + n(eng(x.v)) + " تفاعل")); row.appendChild(m);
        row.appendChild(el("span", "a-row-n", (x.r * 100).toFixed(1) + "%")); card.appendChild(row);
      });
    });
    if (!any) card.appendChild(el("p", "a-note", "لسه التفاعل (تعليقات، مشاركات، حفظ) مش واصل من فريق القراءة. هيظهر هنا تلقائيا أول ما يتسجّل."));
    else card.appendChild(el("p", "a-note", "النسبة = التفاعل ÷ المشاهدات، للفيديوهات اللي فوق 50 مشاهدة بس. المنصات بتقيس التفاعل بشكل مختلف فمقارنتها ببعض تقريبية."));
    main.appendChild(card);
  }

  /* ---- Facebook daily total, best hours, above-average flag, one comparison chart ---- */
  function fbDailyCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "إجمالي مشاهدات فيسبوك كل يوم"));
    var fb = data.facebook; if (!fb) { main.appendChild(card); return; }
    var pub = {}, gain = {};
    fb.videos.forEach(function (v) {
      if (!v.published) return;
      var k = dayKey(new Date(v.published)); var o = pub[k] = pub[k] || { n: 0, s: 0, t: new Date(v.published).getTime() };
      o.n++; o.s += v.views || 0;
    });
    deltas().forEach(function (x) { if (x.p === "facebook") { var k = dayKey(x.t); gain[k] = (gain[k] || 0) + x.d; } });
    var keys = Object.keys(pub).sort(function (a, b) { return pub[b].t - pub[a].t; }).slice(0, 10);
    keys.forEach(function (k) {
      var row = el("div", "a-row"); var m = el("span", "a-row-m");
      m.appendChild(el("b", null, fmtDate(new Date(pub[k].t).toISOString())));
      m.appendChild(el("small", null, pub[k].n + " بوست · اتضاف في اليوم ده: " + (gain[k] ? n(gain[k]) : "مش متسجّل")));
      row.appendChild(m); row.appendChild(el("span", "a-row-n", n(pub[k].s))); card.appendChild(row);
    });
    card.appendChild(el("p", "a-note", "الرقم الكبير = مجموع مشاهدات بوستات اليوم ده (فيسبوك مش بيدّي إجمالي يومي، فبنجمعه من البوستات). \"اتضاف في اليوم\" = الزيادة اللي اتسجّلت فعلا في اليوم ده من كل البوستات، القديمة والجديدة، ومتاحة من 30 نوفمبر بس."));
    main.appendChild(card);
  }

  function bestHoursCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "أحسن ساعات النشر "));
    insTag(card.firstChild, "مؤشر أولي");
    var any = false;
    ["facebook", "tiktok"].forEach(function (pid) {
      var pl = PLATFORMS.filter(function (p) { return p.id === pid; })[0];
      var hrs = {};
      validVids().filter(function (x) { return x.p.id === pid && Date.now() - new Date(x.v.published).getTime() > 6 * 3600000; }).forEach(function (x) {
        var h = new Date(x.v.published).getHours(); var o = hrs[h] = hrs[h] || { n: 0, s: 0 };
        o.n++; o.s += x.v.views || 0;
      });
      var ks = Object.keys(hrs).map(Number).sort(function (a, b) { return a - b; });
      if (!ks.length) return;
      any = true;
      card.appendChild(el("h3", null, pl.name));
      var mx = Math.max.apply(null, ks.map(function (h) { return hrs[h].s / hrs[h].n; })) || 1, best = null;
      ks.forEach(function (h) {
        var a = hrs[h].s / hrs[h].n; if (!best || a > best.a) best = { h: h, a: a, n: hrs[h].n };
        var line = el("div", "a-cmp");
        line.appendChild(el("span", "a-fl", (h < 10 ? "0" : "") + h + ":00"));
        var bar = el("span", "a-cmp-bar"); var f = document.createElement("i"); f.style.width = Math.max(3, a / mx * 100) + "%"; f.style.background = pl.color; bar.appendChild(f); line.appendChild(bar);
        line.appendChild(el("b", null, n(Math.round(a)) + " (" + hrs[h].n + ")"));
        card.appendChild(line);
      });
      card.appendChild(el("p", "a-tip-line", "الأعلى متوسط: الساعة " + best.h + ":00 (" + n(Math.round(best.a)) + " مشاهدة للبوست، من " + best.n + ")."));
    });
    if (!any) card.appendChild(el("p", "a-note", "مفيش بوستات كفاية."));
    card.appendChild(el("p", "a-note", "متوسط مشاهدات البوستات اللي اتنشرت في نفس الساعة (بتوقيت القاهرة)، والرقم بين القوسين عدد البوستات. بنحسب بس البوستات اللي عدّى عليها 6 ساعات. العينة صغيرة، ومعظم الساعات فيها بوست أو اتنين، فده مؤشر مش حكم."));
    main.appendChild(card);
  }

  function aboveAvgCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "فوق المتوسط: كرّر فكرته "));
    var found = 0;
    PLATFORMS.forEach(function (pl) {
      var vs = validVids().filter(function (x) { return x.p.id === pl.id; });
      if (vs.length < 6) return;
      vs.forEach(function (x) {
        var others = vs.filter(function (y) { return y !== x && Date.now() - new Date(y.v.published).getTime() > 6 * 3600000; });
        if (!others.length || Date.now() - new Date(x.v.published).getTime() > 3 * 86400000) return;
        var avg = others.reduce(function (s, y) { return s + (y.v.views || 0); }, 0) / others.length;
        if (avg > 0 && (x.v.views || 0) >= 1.5 * avg && (x.v.views || 0) >= 200) {
          found++;
          var row = el("div", "a-row"); planChip(card, row, pl.id);
          var m = el("span", "a-row-m"); m.appendChild(el("b", null, "⭐ " + cleanTitle(x.v.title)));
          m.appendChild(el("small", null, pl.name + " · " + ((x.v.views || 0) / avg).toFixed(1) + "× متوسط البوستات (" + n(Math.round(avg)) + ")")); row.appendChild(m);
          row.appendChild(el("span", "a-row-n", n(x.v.views || 0))); card.appendChild(row);
        }
      });
    });
    if (!found) card.appendChild(el("p", "a-note", "مفيش بوست فوق المتوسط بقدر 1.5 مرة في آخر 3 أيام."));
    card.appendChild(el("p", "a-note", "بيظهر البوست لما يعدّي 1.5× متوسط باقي بوستات نفس المنصة (وفوق 200 مشاهدة)، عشان نكرر فكرته."));
    main.appendChild(card);
  }

  function compareChartCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "فيسبوك وتيك توك ويوتيوب في رسم واحد"));
    var pts = histPoints();
    if (pts.length < 2) { card.appendChild(el("p", "a-note", "لسه مفيش قراءات كفاية.")); main.appendChild(card); return; }
    var W = 320, H = 170, pl = 8, pr = 8, pt = 10, pb = 20;
    var t0 = new Date(pts[0].t).getTime(), t1 = new Date(pts[pts.length - 1].t).getTime();
    var series = PLATFORMS.map(function (p) {
      var base = pts[0][p.id]; return { p: p, v: pts.map(function (q) { return { t: new Date(q.t).getTime(), y: (q[p.id] || 0) - base }; }) };
    });
    var mx = 1; series.forEach(function (s) { s.v.forEach(function (q) { if (q.y > mx) mx = q.y; }); });
    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", "class": "a-cmpchart" });
    [0, 0.5, 1].forEach(function (f) {
      var y = pt + (1 - f) * (H - pt - pb);
      svg.appendChild(svgEl("line", { x1: pl, x2: W - pr, y1: y, y2: y, stroke: "rgba(0,0,0,.08)" }));
      var tx = svgEl("text", { x: W - pr, y: y - 2, "text-anchor": "end", "font-size": 9, fill: "#888" }); tx.textContent = compact(mx * f); svg.appendChild(tx);
    });
    series.forEach(function (s) {
      var d = s.v.map(function (q, i) { var x = pl + (t1 === t0 ? 0 : (q.t - t0) / (t1 - t0)) * (W - pl - pr), y = pt + (1 - q.y / mx) * (H - pt - pb); return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); }).join("");
      svg.appendChild(svgEl("path", { d: d, fill: "none", stroke: s.p.color, "stroke-width": 2.4, "stroke-linejoin": "round" }));
    });
    var wrap = el("div", null); wrap.setAttribute("dir", "ltr"); wrap.appendChild(svg); card.appendChild(wrap);
    series.forEach(function (s) {
      var last = s.v[s.v.length - 1].y;
      var line = el("div", "a-cmp"); var chip = el("span", "a-chipic"); chip.style.background = s.p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[s.p.id]; line.appendChild(chip);
      line.appendChild(el("b", null, s.p.name + ": +" + n(last) + " مشاهدة من أول قراءة"));
      card.appendChild(line);
    });
    card.appendChild(el("p", "a-note", "كل خط بيبدأ من صفر عند أول قراءة (" + fmtDate(new Date(t0).toISOString()) + " " + fmtTime(new Date(t0).toISOString()) + ") عشان نقارن الزيادة بس، مش الإجمالي."));
    main.appendChild(card);
  }

  function insightsScreen(main) {
    var hero = el("section", "a-hero");
    hero.style.background = "#7c3aed";
    hero.appendChild(el("p", "a-hero-ic", "✦"));
    hero.appendChild(el("p", "a-hero-l", "رؤى"));
    hero.appendChild(el("p", "a-hero-s", "أنماط من أرقامك. اللي عينته صغيرة متعلّم عليه «مؤشر أولي»."));
    main.appendChild(hero);
    if (!loaded().length) { main.appendChild(el("p", "a-err", "لسه بيحمّل…")); return; }
    nextPostCard(main); engagementCard(main); heatmapCard(main); calendarCard(main); donutCard(main); clockCard(main); raceCard(main); funnelCard(main); ratioCard(main); wordsCard(main); sameStoryCard(main); styleCard(main); curvesCard(main);
  }

  /* ---- "what to post next": formats, title patterns, best band (real data only) ---- */
  function nextPostCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "إيه اللي تنزله الجاي "));
    insTag(card.firstChild, "مؤشر أولي");
    var now = Date.now();
    var rows = validVids().map(function (x) {
      var ageH = (now - new Date(x.v.published).getTime()) / 3600000;
      if (!(ageH >= 24)) return null;
      return { raw: x.v.title || "", vpd: (x.v.views || 0) / (ageH / 24), h: new Date(x.v.published).getHours() };
    }).filter(function (r) { return !!r; });
    if (rows.length < 5) {
      card.appendChild(el("p", "a-note", "لسه معظم الفيديوهات عندها أقل من يوم قراءات. أول ما يعدّي يوم على فيديوهات كفاية، الترشيحات هتظهر هنا."));
      main.appendChild(card); return;
    }
    function med(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
    function fmtOf(t) {
      if (t.indexOf("الوريثة") !== -1) return "مسلسل الوريثة";
      if (t.indexOf("اتهام") !== -1) return "مسلسل اتهام";
      if (t.indexOf("يوم عادي") !== -1 || t.indexOf("يوم_عادي") !== -1) return "كوميديا يوم عادي";
      return "محتوى تاني";
    }
    var fmts = {};
    rows.forEach(function (r) { var f = fmtOf(r.raw); (fmts[f] = fmts[f] || []).push(r.vpd); });
    var fl = Object.keys(fmts).map(function (k) { return { k: k, n: fmts[k].length, m: med(fmts[k]) }; }).sort(function (a, b) { return b.m - a.m; });
    card.appendChild(el("h3", null, "الأنواع اللي بتجيب مشاهدات (وسيط مشاهدات/يوم)"));
    var mxF = fl.length ? fl[0].m : 1;
    fl.forEach(function (f, i) {
      var row = el("div", "a-row");
      row.appendChild(el("span", "a-row-n", (i + 1) + "."));
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, f.k));
      var sub = el("small", null, f.n + " فيديو ");
      if (f.n < 3) sub.appendChild(el("span", "a-tag", "عينة صغيرة"));
      m.appendChild(sub);
      row.appendChild(m);
      var nm = el("span", "a-row-n2"); nm.appendChild(el("b", null, n(Math.round(f.m)) + "/يوم"));
      var bar = el("span", "a-cmp-bar a-goalbar"); var fi = document.createElement("i");
      fi.style.width = Math.max(3, Math.round(f.m / mxF * 100)) + "%"; fi.style.background = "#7c3aed"; bar.appendChild(fi);
      nm.appendChild(bar); row.appendChild(nm);
      card.appendChild(row);
    });
    var pats = [
      ["جزء من مسلسل", function (t) { return t.indexOf("الوريثة") !== -1 || t.indexOf("اتهام") !== -1 || t.indexOf("الجزء") !== -1; }],
      ["عنوان فيه سؤال", function (t) { return t.indexOf("؟") !== -1 || t.indexOf("?") !== -1; }],
      ["عنوان فيه إيموجي", function (t) { return /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B50]/u.test(t); }]
    ];
    card.appendChild(el("h3", null, "شكل العنوان"));
    pats.forEach(function (pt) {
      var yes = [], no = [];
      rows.forEach(function (r) { (pt[1](r.raw) ? yes : no).push(r.vpd); });
      if (yes.length < 2 || no.length < 2) return;
      var line = el("div", "a-tip"); line.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      b.textContent = pt[0] + ": وسيط " + n(Math.round(med(yes))) + "/يوم (" + yes.length + " فيديو) مقابل " + n(Math.round(med(no))) + "/يوم للباقي. ";
      if (med(yes) > med(no)) b.appendChild(el("span", "a-tag", "أعلى"));
      line.appendChild(b); card.appendChild(line);
    });
    var bands = [[], [], [], []];
    rows.forEach(function (r) { bands[bandIdx(r.h)].push(r.vpd); });
    var bl = bands.map(function (a, i) { return { i: i, n: a.length, m: med(a) }; }).filter(function (b) { return b.n >= 2; }).sort(function (a, b) { return b.m - a.m; });
    if (bl.length) {
      card.appendChild(el("h3", null, "أحسن وقت للنشر حتى دلوقتي"));
      bl.forEach(function (b) {
        var row = el("div", "a-row");
        var m = el("span", "a-row-m"); m.appendChild(el("b", null, BANDS[b.i])); m.appendChild(el("small", null, b.n + " فيديو")); row.appendChild(m);
        row.appendChild(el("span", "a-row-n2", n(Math.round(b.m)) + "/يوم"));
        card.appendChild(row);
      });
    }
    var win = fl.filter(function (f) { return f.n >= 3; })[0];
    if (win) {
      var line2 = el("div", "a-tip"); line2.appendChild(el("span", "a-tip-dot"));
      var b2 = el("span", null);
      b2.textContent = "الخلاصة من أرقامك: «" + win.k + "» جايب أعلى وسيط (" + n(Math.round(win.m)) + " مشاهدة/يوم من " + win.n + " فيديو)، فالجاي منه هو أقوى مرشّح للنشر الجاي. ";
      b2.appendChild(el("span", "a-tag", "من أرقامك"));
      line2.appendChild(b2); card.appendChild(line2);
    }
    card.appendChild(el("p", "a-note", "بنحسب وسيط مشاهدات/يوم للفيديوهات اللي عدّى عليها يوم أو أكتر بس (" + rows.length + " فيديو)، عشان منقارنش فيديو ساعاته قليلة بفيديو قديم. العينة لسه صغيرة، والترتيب ممكن يتغير مع قراءات أكتر."));
    main.appendChild(card);
  }

  /* ---- "اليوم" tab: weekly goal, daily summary, schedule, comments ---- */
  function cleanTitle(t) { return (t || "").replace(/#\S+/g, "").replace(/\s*created by.*$/i, "").replace(/\s+/g, " ").trim().slice(0, 60); }
  function sameDay(iso, d) { var x = new Date(iso); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate(); }
  function followerSeries(g) {
    var bf = (backfill && backfill.followers && backfill.followers[g.id]) || [];
    var pts = bf.map(function (b) { var o = { t: b.t }; o[g.key] = b.v; return o; })
      .concat(histPoints().filter(function (p) { return p[g.key] !== undefined; }));
    var cur = data[g.id] ? (data[g.id].followers || data[g.id].subscribers || 0) : 0;
    if (cur) { var co = { t: (data[g.id].updated || new Date().toISOString()) }; co[g.key] = cur; pts.push(co); }
    return pts.sort(function (x, y) { return new Date(x.t) - new Date(y.t); }).map(function (p) { return { t: new Date(p.t).getTime(), v: p[g.key] }; });
  }
  function gainSince(series, since) {
    if (series.length < 1) return null;
    var before = series.filter(function (p) { return p.t <= since.getTime(); });
    var base = before.length ? before[before.length - 1] : series[0];
    var last = series[series.length - 1];
    return { base: base, last: last, gain: last.v - base.v };
  }

  function weeklyGoalCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "هدف الأسبوع للمتابعين"));
    var now = new Date();
    var monday = new Date(now); monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    var daysLeft = Math.max(0, 7 - (now - monday) / 86400000);
    var anyData = false;
    GOALS.forEach(function (g) {
      var s = followerSeries(g), r = gainSince(s, monday);
      if (!r) return;
      anyData = true;
      var elapsedDays = (r.last.t - r.base.t) / 86400000;
      var cfg = extra.goals && extra.goals.weekly_followers && extra.goals.weekly_followers[g.id];
      card.appendChild(el("h3", null, g.label + " (دلوقتي " + n(r.last.v) + ")"));
      card.appendChild(el("p", "a-goal-l", "+" + n(Math.max(0, r.gain)) + " من أول قراءة في الأسبوع" + (cfg ? " من هدف " + n(cfg) + (extra.goals && extra.goals.auto ? " (متحدد تلقائي من معدل النمو الحالي)" : "") : "")));
      if (cfg) {
        var bar = el("span", "a-cmp-bar a-goalbar"); var f = document.createElement("i");
        f.style.width = Math.max(2, Math.min(100, Math.round(r.gain / cfg * 100))) + "%"; f.style.background = PLATFORMS.filter(function (p) { return p.id === g.id; })[0].color; bar.appendChild(f);
        card.appendChild(bar);
      }
      var line = el("div", "a-tip"); line.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      if (elapsedDays < 1) {
        b.textContent = "لسه معدل الأسبوع مش واضح (القراءات من أقل من يوم). هنحسب التوقّع بعد يوم من القراءات عشان ما نبالغش. ";
      } else {
        var pace = r.gain / elapsedDays, projGain = Math.max(0, Math.round(r.gain + pace * daysLeft));
        b.textContent = "بمعدل " + pace.toFixed(1) + " متابع/يوم، نهاية الأسبوع غالبا +" + n(projGain) + (cfg ? (projGain >= cfg ? ". قريب من هدفك أو أعلى." : ". ناقص تقريبا " + n(cfg - projGain) + " عن هدفك.") : ".") + " ";
        b.appendChild(el("span", "a-tag", "توقّع"));
      }
      line.appendChild(b); card.appendChild(line);
    });
    if (!anyData) card.appendChild(el("p", "a-note", "لسه مفيش قراءات متابعين."));
    card.appendChild(el("p", "a-note", "الأسبوع بيبدأ الاتنين. الحساب من أول قراءة حقيقية في الأسبوع. لما تحدد رقم هدف هيظهر شريط التقدّم."));
    main.appendChild(card);
  }

  function dailySummaryCard(main) {
    var card = el("section", "a-card");
    var today = new Date();
    card.appendChild(el("h2", null, "ملخص النهارده"));
    var vs = validVids();
    var todays = vs.filter(function (x) { return sameDay(x.v.published, today); }).sort(function (a, b) { return b.v.views - a.v.views; });
    var older = vs.filter(function (x) { return !sameDay(x.v.published, today); });
    var oldAvg = older.length ? older.reduce(function (s, x) { return s + (x.v.views || 0); }, 0) / older.length : 0;
    var mid = new Date(today); mid.setHours(0, 0, 0, 0);
    var pts = histPoints();
    var statItems = [];
    if (pts.length >= 2) {
      var r = gainSince(pts.map(function (p) { return { t: new Date(p.t).getTime(), v: p.total }; }), mid);
      if (r) statItems.push(["+" + n(Math.max(0, r.gain)), "مشاهدات زيادة النهارده"]);
    }
    GOALS.forEach(function (g) {
      var r2 = gainSince(followerSeries(g), mid);
      if (r2) statItems.push(["+" + n(Math.max(0, r2.gain)), g.label + " النهارده"]);
    });
    statItems.push([String(todays.length), "فيديو اتنشر النهارده"]);
    card.appendChild(statCard(statItems));
    if (todays.length) {
      card.appendChild(el("h3", null, "اللي اتنشر النهارده"));
      todays.forEach(function (x) {
        var row = el("div", "a-row");
        var chip = el("span", "a-chipic"); chip.style.background = x.p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[x.p.id];
        row.appendChild(chip);
        var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(x.v.title))); m.appendChild(el("small", null, x.p.name + " · " + fmtTime(x.v.published)));
        row.appendChild(m);
        var nm = el("span", "a-row-n2"); nm.appendChild(el("b", null, n(x.v.views)));
        var ratio = oldAvg ? x.v.views / oldAvg : 0;
        nm.appendChild(el("small", null, oldAvg ? (ratio >= 1 ? "فوق" : "تحت") + " المتوسط (" + n(Math.round(oldAvg)) + ")" : ""));
        row.appendChild(nm);
        card.appendChild(row);
      });
      var top = todays[0];
      var line = el("div", "a-tip"); line.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      b.textContent = "أنجح فيديو النهارده: «" + cleanTitle(top.v.title) + "» على " + top.p.name + " بـ " + n(top.v.views) + " مشاهدة. " + (oldAvg ? (top.v.views >= oldAvg ? "أعلى من متوسط الفيديوهات الأقدم." : "لسه أقل من متوسط الفيديوهات الأقدم، والفيديو الجديد محتاج وقت.") : "") + " ";
      b.appendChild(el("span", "a-tag", "من أرقامك"));
      line.appendChild(b); card.appendChild(line);
    } else card.appendChild(el("p", "a-note", "لسه مفيش فيديو اتنشر النهارده."));
    card.appendChild(el("p", "a-note", "الفيديوهات الجديدة بتبدأ بمشاهدات قليلة، فمقارنتها بالمتوسط في أول ساعات مش حكم."));
    main.appendChild(card);
  }

  function scheduleCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "جدول النشر"));
    var s = extra.schedule;
    if (!s || !s.items || !s.items.length) {
      card.appendChild(el("p", "a-note", "لسه الجدول مش متغذّي. لما فريق الإنتاج يبعت مواعيد الأجزاء الجاية هتظهر هنا مع عدد الأجزاء الاحتياطي الجاهزة."));
      if (s && s.reserve_ready != null) card.appendChild(el("p", "a-tip-line", "أجزاء احتياطي جاهزة: " + s.reserve_ready));
      main.appendChild(card); return;
    }
    if (s.reserve_ready != null) card.appendChild(el("p", "a-tip-line", "أجزاء احتياطي جاهزة: " + s.reserve_ready));
    s.items.slice().sort(function (a, b) { return new Date(a.when) - new Date(b.when); }).forEach(function (it) {
      var row = el("div", "a-row");
      var pl = PLATFORMS.filter(function (p) { return p.id === it.platform; })[0];
      if (pl) { var chip = el("span", "a-chipic"); chip.style.background = pl.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[pl.id]; row.appendChild(chip); }
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, it.title || ""));
      m.appendChild(el("small", null, fmtDate(it.when) + " · " + fmtTime(it.when)));
      row.appendChild(m);
      row.appendChild(el("span", "a-row-n", it.status || ""));
      card.appendChild(row);
    });
    if (s.updated) card.appendChild(el("p", "a-note", "آخر تحديث للجدول " + ago(s.updated) + "."));
    main.appendChild(card);
  }

  function commentsCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "آخر تعليقات تيك توك"));
    var c = extra.comments;
    if (!c || !c.items || !c.items.length) {
      card.appendChild(el("p", "a-note", "لسه التعليقات مش متغذّية. لما تتسجّل هتظهر هنا بأسماء أصحابها مع علامة اتردّ عليه ولا لأ."));
      main.appendChild(card); return;
    }
    var replied = c.items.filter(function (i) { return i.replied; }).length;
    card.appendChild(el("p", "a-tip-line", "اتردّ على " + replied + " من " + c.items.length));
    c.items.slice(0, 12).forEach(function (i) {
      var d = el("div", "a-tip"); d.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      if (i.user) b.appendChild(el("b", null, i.user + ": "));
      b.appendChild(document.createTextNode("«" + (i.text || "") + "» "));
      if (i.video) b.appendChild(el("small", null, " على: " + i.video + " "));
      b.appendChild(el("span", "a-tag", i.replied ? "اتردّ" : "لسه"));
      if (i.replied && i.reply) { b.appendChild(document.createElement("br")); b.appendChild(el("small", null, "الرد: " + i.reply)); }
      d.appendChild(b); card.appendChild(d);
    });
    if (c.updated) card.appendChild(el("p", "a-note", "آخر تحديث " + ago(c.updated) + "."));
    main.appendChild(card);
  }

  /* ---- alerts, best/worst, data health ---- */
  var CADENCE_MIN = { tiktok: 15, youtube: 60, facebook: 60 };
  function healthCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "صحة البيانات"));
    PLATFORMS.forEach(function (p) {
      var d = data[p.id];
      var row = el("div", "a-row");
      var chip = el("span", "a-chipic"); chip.style.background = p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[p.id]; row.appendChild(chip);
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, p.name));
      var min = d && d.updated ? (Date.now() - new Date(d.updated).getTime()) / 60000 : null;
      var late = min === null || min > CADENCE_MIN[p.id] * 2.5;
      m.appendChild(el("small", null, min === null ? "مفيش قراءة" : "آخر قراءة " + ago(d.updated)));
      row.appendChild(m);
      var st = el("span", "a-row-n", late ? "متأخر" : "سليم"); st.style.color = late ? "#d93025" : "#0f766e"; st.style.direction = "rtl";
      row.appendChild(st); card.appendChild(row);
    });
    card.appendChild(el("p", "a-note", "لو منصة اتأخرت أكتر من ضعفين ونص من ميعاد قراءتها، يبقى الأرقام فيها قديمة، مش إن المشاهدات وقفت."));
    main.appendChild(card);
  }

  function alertsCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "تنبيهات"));
    var items = [];
    if (vhist && vhist.videos) {
      Object.keys(vhist.videos).forEach(function (k) {
        var e = vhist.videos[k], pts = (e.pts || []).slice().sort(function (a, b) { return a[0] - b[0]; });
        if (pts.length < 3) return;
        var last = pts[pts.length - 1], now = last[0];
        var ref = pts.filter(function (q) { return q[0] <= now - 1800; });
        var recent = ref.length ? ref[ref.length - 1] : null;
        var first = pts[0];
        if (recent && recent[0] > first[0] + 1800) {
          var hrR = (last[0] - recent[0]) / 3600, gR = last[1] - recent[1];
          var hrE = (recent[0] - first[0]) / 3600, gE = recent[1] - first[1];
          if (gR >= 100 && hrR > 0 && hrE > 0 && (gR / hrR) >= 2 * (gE / hrE) + 20) items.push({ k: k, t: "🚀 قفزة", txt: "+" + n(gR) + " في آخر " + Math.round(hrR * 60) + " دقيقة (أسرع من معدله قبل كده)" });
        }
        var pub = e.published ? new Date(e.published).getTime() / 1000 : null;
        var sixh = pts.filter(function (q) { return q[0] <= now - 6 * 3600; });
        if (pub && now - pub > 86400 && sixh.length && last[1] - sixh[sixh.length - 1][1] === 0) items.push({ k: k, t: "⏸ واقف", txt: "ما زادش 6 ساعات أو أكتر (عمره أكتر من يوم)" });
      });
    }
    items.slice(0, 8).forEach(function (it) {
      var p = PLATFORMS.filter(function (x) { return x.id === it.k.split(":")[0]; })[0];
      var e = vhist.videos[it.k];
      var row = el("div", "a-row");
      if (p) { var chip = el("span", "a-chipic"); chip.style.background = p.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[p.id]; row.appendChild(chip); }
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, it.t + " " + cleanTitle(e.title))); m.appendChild(el("small", null, it.txt)); row.appendChild(m);
      card.appendChild(row);
    });
    if (!items.length) card.appendChild(el("p", "a-note", "مفيش تنبيهات دلوقتي. بتظهر هنا لما فيديو يقفز أو يقف، وبتحتاج ساعات من القراءات المتتالية لكل فيديو (التسجيل بدأ النهارده)."));
    main.appendChild(card);
  }

  function bestWorstCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "الأحسن والأضعف على كل منصة"));
    var weekAgo = Date.now() - 7 * 86400000, any = false;
    PLATFORMS.forEach(function (p) {
      var vs = validVids().filter(function (x) { return x.p.id === p.id && new Date(x.v.published).getTime() >= weekAgo && (Date.now() - new Date(x.v.published).getTime()) > 6 * 3600000; })
        .sort(function (a, b) { return (b.v.views || 0) - (a.v.views || 0); });
      if (vs.length < 2) return;
      any = true;
      card.appendChild(el("h3", null, p.name));
      [["الأحسن", vs[0]], ["الأضعف", vs[vs.length - 1]]].forEach(function (z) {
        var row = el("div", "a-row");
        var m = el("span", "a-row-m"); m.appendChild(el("b", null, z[0] + ": " + cleanTitle(z[1].v.title))); m.appendChild(el("small", null, fmtDate(z[1].v.published))); row.appendChild(m);
        row.appendChild(el("span", "a-row-n", n(z[1].v.views || 0)));
        card.appendChild(row);
      });
    });
    if (!any) card.appendChild(el("p", "a-note", "مفيش فيديوهات كفاية."));
    card.appendChild(el("p", "a-note", "آخر 7 أيام، والفيديوهات الأقدم من 6 ساعات بس عشان الجديد ما يتظلمش."));
    main.appendChild(card);
  }

  /* ---- "الخطة" tab: forecast, trends, slate, rules from plan.json ---- */
  function platId(name) { var s = String(name || "").toLowerCase(); return s.indexOf("tik") >= 0 ? "tiktok" : s.indexOf("you") >= 0 ? "youtube" : s.indexOf("face") >= 0 ? "facebook" : null; }
  function normT(t) { return cleanTitle(t).replace(/[^\u0621-\u064A0-9a-zA-Z ]/g, "").replace(/\s+/g, " ").trim(); }
  function findActual(it) {
    var pid = platId(it.platform); if (!pid || !data[pid]) return null;
    var a = normT(it.title); if (a.length < 6) return null;
    var hit = null;
    data[pid].videos.forEach(function (v) {
      if (!v.published || String(v.published).slice(0, 10) !== it.date) return;
      var b = normT(v.title);
      if (b && (b.indexOf(a.slice(0, 14)) === 0 || a.indexOf(b.slice(0, 14)) === 0)) hit = v;
    });
    return hit;
  }
  function planChip(card, row, pid) {
    var pl = PLATFORMS.filter(function (p) { return p.id === pid; })[0];
    if (!pl) return;
    var chip = el("span", "a-chipic"); chip.style.background = pl.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[pid]; row.appendChild(chip);
  }
  var STATUS_AR = { planned: "مخطّط", idea: "فكرة", scheduled: "مجدول", posted: "اتنشر", done: "تم", ready: "جاهز", draft: "مسودة", "needs decision": "محتاج قرار", "new story under selection": "قصة جديدة قيد الاختيار", "optional repost": "إعادة نشر اختيارية", "in production": "قيد الإنتاج" };
  var FORMAT_AR = { comedy: "كوميدي", series: "مسلسل", lesson: "درس", sequel: "جزء تاني", remix: "ريمكس" };

  function planForecastWeek(main, pl) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "توقّع الأسبوع "));
    insTag(card.firstChild, "توقّع مش وعد");
    (pl.forecast_week || []).forEach(function (w) {
      var pid = platId(w.platform);
      var row = el("div", "a-row"); planChip(card, row, pid);
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, (w.week || "") + " · " + (w.platform || "")));
      var vd = w.views_per_day || {};
      m.appendChild(el("small", null, (w.posts_per_day ? w.posts_per_day + " بوست/يوم · " : "") + "يوميا: " + n(vd.low) + " – " + n(vd.expected) + " – " + n(vd.high)));
      if (w.views_week) m.appendChild(el("small", null, "الأسبوع: " + n(w.views_week.low) + " – " + n(w.views_week.expected) + " – " + n(w.views_week.high)));
      if (w.note) { var nt = el("small", null, w.note); nt.setAttribute("dir", "auto"); m.appendChild(nt); }
      row.appendChild(m); row.appendChild(el("span", "a-row-n", compact(vd.expected || 0))); card.appendChild(row);
    });
    card.appendChild(el("p", "a-note", "الترتيب: أقل – متوقّع – أعلى. الرقم الكبير = المتوقّع في اليوم."));
    if (pl.assumptions) { var a = el("p", "a-note", "افتراضات: " + pl.assumptions); a.setAttribute("dir", "auto"); card.appendChild(a); }
    main.appendChild(card);
  }

  function planRamp(main, pl) {
    if (!pl.ramp || !pl.ramp.length) return;
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "خطة تصاعد فيسبوك"));
    pl.ramp.forEach(function (r) {
      var d = el("div", "a-tip"); d.appendChild(el("span", "a-tip-dot"));
      d.appendChild(el("span", null, (r.date ? fmtDate(r.date + "T12:00:00") + ": " : "") + r.text)); card.appendChild(d);
    });
    main.appendChild(card);
  }

  function planSlate(main, pl) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "جدول 7 أيام: التوقّع مقابل الفعلي"));
    var fmap = {};
    (pl.forecast || []).forEach(function (f) { fmap[f.date + "|" + platId(f.platform) + "|" + f.title] = f; });
    var days = {};
    (pl.slate || []).forEach(function (s) { (days[s.date] = days[s.date] || []).push(s); });
    var hit = 0, inRange = 0;
    Object.keys(days).sort().forEach(function (d) {
      card.appendChild(el("h3", null, fmtDate(d + "T12:00:00")));
      days[d].sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); }).forEach(function (s) {
        var pid = platId(s.platform), f = fmap[s.date + "|" + pid + "|" + s.title], act = findActual(s);
        var row = el("div", "a-row"); planChip(card, row, pid);
        var m = el("span", "a-row-m"); m.appendChild(el("b", null, s.title || ""));
        m.appendChild(el("small", null, (s.time || "") + " · " + (FORMAT_AR[s.format] || s.format || "") + " · " + (STATUS_AR[s.status] || s.status || "")));
        if (f) m.appendChild(el("small", null, "توقّع: " + n(f.low) + " – " + n(f.expected) + " – " + n(f.high)));
        if (act && f) {
          hit++; var v = act.views || 0, tag = v > f.high ? "فوق التوقّع 🚀" : v < f.low ? "تحت التوقّع" : "داخل المدى";
          if (v >= f.low && v <= f.high) inRange++;
          m.appendChild(el("small", null, "الفعلي: " + n(v) + " · " + tag));
        } else if (act) m.appendChild(el("small", null, "الفعلي: " + n(act.views || 0)));
        row.appendChild(m);
        if (s.status === "needs decision" || s.status === "new story under selection") row.appendChild(el("span", "a-tag", STATUS_AR[s.status]));
        if (act) row.appendChild(el("span", "a-row-n", n(act.views || 0)));
        card.appendChild(row);
      });
    });
    if (hit) card.appendChild(el("p", "a-tip-line", "اتقارن " + hit + " عنصر بالفعلي، منهم " + inRange + " داخل المدى."));
    card.appendChild(el("p", "a-note", "الفعلي بيظهر أول ما الفيديو يتنشر وبنلاقيه في أرقامنا بنفس التاريخ وأول كلمات العنوان. الأرقام الفعلية بتكمل تتجمع خلال أول 24 ساعة."));
    main.appendChild(card);
  }

  function planTrends(main, pl) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "ترندات "));
    insTag(card.firstChild, "رأي فريق الإنتاج");
    (pl.trends || []).forEach(function (t) {
      var low = /low/i.test(t.confidence || "");
      var d = el("div", "a-tip"); d.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      var h = el("b", null, (t.platform || "") + ": " + (t.trend || "")); h.setAttribute("dir", "auto"); b.appendChild(h); b.appendChild(document.createElement("br"));
      var im = el("small", null, "المعنى: " + (t.implication || "")); im.setAttribute("dir", "auto"); b.appendChild(im); b.appendChild(document.createTextNode(" "));
      b.appendChild(el("span", "a-tag", low ? "ثقة ضعيفة: تقدير فريق الإنتاج، مش ترند متأكد منه" : "ثقة متوسطة"));
      if (t.source && /^https?:\/\//.test(t.source)) { b.appendChild(document.createTextNode(" ")); var a = el("a", null, "المصدر"); a.href = t.source; a.target = "_blank"; a.rel = "noopener noreferrer"; b.appendChild(a); }
      d.appendChild(b); card.appendChild(d);
    });
    card.appendChild(el("p", "a-note", "الترندات مقروءة من مقالات منشورة وتقدير فريق الإنتاج، مش من تحليلات المنصات الرسمية."));
    main.appendChild(card);
  }

  function planRules(main, pl) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "قواعد القرار"));
    (pl.rules || []).forEach(function (r) { var d = el("div", "a-tip"); d.appendChild(el("span", "a-tip-dot")); var s = el("span", null, r); s.setAttribute("dir", "auto"); d.appendChild(s); card.appendChild(d); });
    if (pl.updated) card.appendChild(el("p", "a-note", "آخر تحديث للخطة " + ago(pl.updated) + "."));
    main.appendChild(card);
  }

  function planScreen(main) {
    var hero = el("section", "a-hero");
    hero.style.background = "#0369a1";
    hero.appendChild(el("p", "a-hero-ic", "◎"));
    hero.appendChild(el("p", "a-hero-l", "الخطة"));
    hero.appendChild(el("p", "a-hero-s", "توقّعات، ترندات، وجدول النشر. كلها تقديرات، مش حقائق."));
    main.appendChild(hero);
    var pl = extra.plan;
    if (!pl) { main.appendChild(el("p", "a-err", "الخطة لسه ما اتحمّلتش.")); return; }
    planForecastWeek(main, pl); planRamp(main, pl); planSlate(main, pl); planTrends(main, pl); planRules(main, pl);
  }

  /* ---- "الأرشيف": every video ever seen, searchable, with daily history ---- */
  var archive = { videos: null, days: null, loading: false, q: "", plat: "all", sort: "date" };
  function loadArchive(cb) {
    if (archive.videos || archive.loading) return;
    archive.loading = true;
    Promise.all(["videos", "days"].map(function (nm) {
      return fetch("data/archive/" + nm + ".json?ts=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return null; });
    })).then(function (r) { archive.videos = (r[0] && r[0].videos) || {}; archive.days = (r[1] && r[1].days) || {}; archive.loading = false; cb(); });
  }
  function archiveScreen(main) {
    var hero = el("section", "a-hero");
    hero.style.background = "#475569";
    hero.appendChild(el("p", "a-hero-ic", "▤"));
    hero.appendChild(el("p", "a-hero-l", "الأرشيف"));
    hero.appendChild(el("p", "a-hero-s", "كل فيديو اتسجّل، بتاريخ كل يوم. بيتحفظ ومابيتمسحش."));
    main.appendChild(hero);
    if (!archive.videos) { main.appendChild(el("p", "a-err", "بيحمّل الأرشيف…")); loadArchive(function () { if (route() === "/archive") render(); }); return; }
    var list = Object.keys(archive.videos).map(function (k) { var e = archive.videos[k]; e._k = k; return e; });
    var card = el("section", "a-card");
    var q = document.createElement("input"); q.type = "search"; q.placeholder = "ابحث في العناوين…"; q.value = archive.q; q.className = "a-search";
    card.appendChild(q);
    var bar = el("div", "a-chips");
    [["all", "الكل"], ["tiktok", "تيك توك"], ["youtube", "يوتيوب"], ["facebook", "فيسبوك"]].forEach(function (x) {
      var b = el("button", "a-chip" + (archive.plat === x[0] ? " on" : ""), x[1]); b.onclick = function () { archive.plat = x[0]; render(); }; bar.appendChild(b);
    });
    [["date", "الأحدث"], ["views", "الأعلى مشاهدة"], ["eng", "الأعلى تفاعل"]].forEach(function (x) {
      var b = el("button", "a-chip" + (archive.sort === x[0] ? " on" : ""), x[1]); b.onclick = function () { archive.sort = x[0]; render(); }; bar.appendChild(b);
    });
    card.appendChild(bar);
    var body = el("div", null); card.appendChild(body);
    var cnt = el("p", "a-tip-line", ""); card.insertBefore(cnt, body);
    function last(e) { return e.last || {}; }
    function engOf(e) { var l = last(e); return (l.likes || 0) + (l.comments || 0) + (l.shares || 0) + (l.saves || 0); }
    function draw() {
      body.textContent = "";
      var term = archive.q.trim().toLowerCase();
      var rows = list.filter(function (e) { return (archive.plat === "all" || e.platform === archive.plat) && (!term || (e.title || "").toLowerCase().indexOf(term) >= 0); });
      rows.sort(function (a, b) {
        if (archive.sort === "views") return (last(b).views || 0) - (last(a).views || 0);
        if (archive.sort === "eng") return engOf(b) - engOf(a);
        return new Date(b.published || 0) - new Date(a.published || 0);
      });
      cnt.textContent = rows.length + " فيديو من " + list.length;
      rows.slice(0, 200).forEach(function (e) {
        var pl = PLATFORMS.filter(function (p) { return p.id === e.platform; })[0];
        var row = el("div", "a-row a-arch");
        if (pl) { var chip = el("span", "a-chipic"); chip.style.background = pl.color; chip.style.color = "#fff"; chip.innerHTML = ICONS[pl.id]; row.appendChild(chip); }
        var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(e.title) || "(بدون عنوان)"));
        var l = last(e), bits = [e.published ? fmtDate(e.published) : "", engOf(e) ? n(engOf(e)) + " تفاعل" : "", l.comments ? n(l.comments) + " تعليق" : ""].filter(Boolean);
        m.appendChild(el("small", null, bits.join(" · "))); row.appendChild(m);
        row.appendChild(el("span", "a-row-n", n(l.views || 0)));
        var det = el("div", "a-arch-d"); det.style.display = "none";
        row.onclick = function () {
          if (det.style.display === "none") {
            det.textContent = "";
            var tb = el("div", "a-arch-t");
            tb.appendChild(el("p", "a-note", "اليوم · مشاهدات · إعجاب · تعليق · مشاركة · حفظ"));
            Object.keys(e.days || {}).sort().reverse().forEach(function (d) {
              var c = e.days[d];
              var r = el("p", "a-arch-r", d + "  ·  " + [c.v, c.l, c.c, c.s, c.sv].map(function (x) { return x === undefined ? "–" : n(x); }).join("  ·  "));
              tb.appendChild(r);
            });
            if (e.url) { var a = el("a", null, "افتح الفيديو"); a.href = e.url; a.target = "_blank"; a.rel = "noopener noreferrer"; tb.appendChild(a); }
            det.appendChild(tb);
          }
          det.style.display = det.style.display === "none" ? "block" : "none";
        };
        body.appendChild(row); body.appendChild(det);
      });
      if (rows.length > 200) body.appendChild(el("p", "a-note", "بنعرض أول 200 نتيجة. ضيّق البحث لباقي النتائج."));
    }
    q.oninput = function () { archive.q = q.value; draw(); };
    draw(); main.appendChild(card);

    var dc = el("section", "a-card");
    dc.appendChild(el("h2", null, "سجل الأيام (أرقام الحسابات)"));
    var ds = Object.keys(archive.days || {}).sort().reverse();
    ds.forEach(function (d) {
      var x = archive.days[d];
      var line = d + ": مشاهدات تيك توك " + n(x.tiktok) + " · يوتيوب " + n(x.youtube) + " · فيسبوك " + n(x.facebook) +
        (x.tiktok_followers != null ? " · متابعين تيك توك " + n(x.tiktok_followers) : "") + (x.facebook_followers != null ? " · فيسبوك ≈" + n(x.facebook_followers) : "") + (x.youtube_subscribers != null ? " · مشتركين يوتيوب " + n(x.youtube_subscribers) : "");
      dc.appendChild(el("p", "a-arch-r", line));
    });
    dc.appendChild(el("p", "a-note", "آخر قراءة في كل يوم (بتوقيت القاهرة). التسجيل بدأ 30 نوفمبر 2026."));
    main.appendChild(dc);
  }

  /* ---- 50k goal, pace vs yesterday, watch time, follower growth, weekly summary ---- */
  var FB_DAILY_GOAL = 50000;
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function gainedBetween(pid, t0, t1) {
    var pts = histPoints().filter(function (p) { return p[pid] !== undefined; });
    if (!pts.length) return null;
    var first = new Date(pts[0].t).getTime();
    if (first > t1.getTime()) return null;
    function at(t) { var r = null; pts.forEach(function (p) { if (new Date(p.t).getTime() <= t.getTime()) r = p; }); return r; }
    var a = at(t0) || pts[0], b = at(t1);
    if (!a || !b) return null;
    return { gain: Math.max(0, b[pid] - a[pid]), partial: first > t0.getTime(), from: first };
  }
  function goalCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "هدف 50 ألف مشاهدة في اليوم (فيسبوك)"));
    var g = gainedBetween("facebook", startOfDay(new Date()), new Date());
    if (!g) { card.appendChild(el("p", "a-note", "لسه مفيش قراءات النهارده.")); main.appendChild(card); return; }
    var pct = Math.min(100, g.gain / FB_DAILY_GOAL * 100);
    var big = el("p", "a-tip-line", n(g.gain) + " من " + n(FB_DAILY_GOAL) + " (" + pct.toFixed(1) + "%) · فاضل " + n(Math.max(0, FB_DAILY_GOAL - g.gain)));
    card.appendChild(big);
    var bar = el("span", "a-cmp-bar"); var f = document.createElement("i"); f.style.width = Math.max(2, pct) + "%"; f.style.background = "#1a73e8"; bar.appendChild(f); card.appendChild(bar);
    var now = new Date(), hrs = now.getHours() + now.getMinutes() / 60;
    if (hrs >= 6 && !g.partial) card.appendChild(el("p", "a-note", "بمعدل النهارده لحد دلوقتي، اليوم هيقفل تقريبا على " + n(Math.round(g.gain / hrs * 24)) + " (تقدير بسيط، بيتغيّر مع المواعيد)."));
    card.appendChild(el("p", "a-note", "المشاهدات اللي اتضافت على فيسبوك من 12 الصبح، من كل البوستات، من قراءاتنا. " + (g.partial ? "التسجيل بدأ " + fmtTime(new Date(g.from).toISOString()) + " النهارده، فالرقم ناقص من الأول." : "")));
    main.appendChild(card);
  }

  function paceCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "سرعة النهارده مقابل إمبارح (نفس الساعة)"));
    var now = new Date(), ys = startOfDay(now); ys.setDate(ys.getDate() - 1);
    var ysame = new Date(now); ysame.setDate(ysame.getDate() - 1);
    var any = false, missing = false;
    PLATFORMS.forEach(function (p) {
      var t = gainedBetween(p.id, startOfDay(now), now), y = gainedBetween(p.id, ys, ysame);
      var row = el("div", "a-row"); planChip(card, row, p.id);
      var m = el("span", "a-row-m"); m.appendChild(el("b", null, p.name));
      if (!t || !y) { missing = true; m.appendChild(el("small", null, "مفيش قراءات إمبارح للمقارنة لسه")); row.appendChild(m); row.appendChild(el("span", "a-row-n", t ? "+" + n(t.gain) : "–")); }
      else {
        any = true; var diff = y.gain ? Math.round((t.gain - y.gain) / y.gain * 100) : null;
        m.appendChild(el("small", null, "النهارده +" + n(t.gain) + " · إمبارح لحد " + fmtTime(ysame.toISOString()) + " +" + n(y.gain) + (y.partial ? " (إمبارح ناقص)" : "")));
        row.appendChild(m); var tg = el("span", "a-row-n", diff === null ? "–" : (diff > 0 ? "▲ " : diff < 0 ? "▼ " : "") + Math.abs(diff) + "%"); tg.style.color = diff > 0 ? "#0f766e" : diff < 0 ? "#d93025" : "inherit"; row.appendChild(tg);
      }
      card.appendChild(row);
    });
    card.appendChild(el("p", "a-note", missing ? "تسجيل المشاهدات بدأ 30 نوفمبر الصبح، فالمقارنة بإمبارح هتشتغل من 1 ديسمبر." : "المشاهدات المضافة من 12 الصبح لحد نفس الساعة، قراءاتنا بس."));
    main.appendChild(card);
  }

  function watchCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "مين بيخلّي الناس تكمل؟ (مدة المشاهدة)"));
    var fb = data.facebook, list = fb ? fb.videos.filter(function (v) { return v.avg_watch_sec != null && (v.views || 0) >= 100; }) : [];
    list.sort(function (a, b) { return b.avg_watch_sec - a.avg_watch_sec; });
    if (!list.length) card.appendChild(el("p", "a-note", "لسه مفيش مدة مشاهدة."));
    var mx = list.length ? list[0].avg_watch_sec : 1;
    list.slice(0, 10).forEach(function (v) {
      var row = el("div", "a-row"); var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(v.title)));
      var bar = el("span", "a-cmp-bar"); var f = document.createElement("i"); f.style.width = Math.max(3, v.avg_watch_sec / mx * 100) + "%"; f.style.background = "#1a73e8"; bar.appendChild(f); m.appendChild(bar);
      var r3 = v.views_3s != null && v.views ? Math.round(v.views_3s / v.views * 100) + "% عدّوا 3 ثواني · " : "";
      m.appendChild(el("small", null, r3 + n(v.views) + " مشاهدة")); row.appendChild(m);
      row.appendChild(el("span", "a-row-n", v.avg_watch_sec + " ث")); card.appendChild(row);
    });
    card.appendChild(el("p", "a-note", "متوسط مدة المشاهدة لكل بوست على فيسبوك (من Business Suite)، للبوستات فوق 100 مشاهدة. تيك توك ويوتيوب مفيهمش مدة مشاهدة في بياناتنا العامة، ومحتاجين أرقام من الحساب نفسه عشان نضيفها. ومدة المشاهدة بتتأثر بطول الكليب، فالكليب الأطول ممكن يطلع رقمه أكبر بالثواني."));
    main.appendChild(card);
  }

  function followerGrowthCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "نمو المتابعين يوم بيوم"));
    var defs = [["tiktok_followers", "تيك توك", "tiktok"], ["youtube_subscribers", "يوتيوب", "youtube"], ["facebook_followers", "فيسبوك", "facebook"]];
    defs.forEach(function (d) {
      var rows = followerDaily(d[0]);
      card.appendChild(el("h3", null, d[1] + (d[2] === "facebook" ? " (الرقم تقريبي، بيتقرّب لأقرب 100)" : "")));
      if (!rows.length) { card.appendChild(el("p", "a-note", "لسه مفيش قراءات.")); return; }
      rows.slice(-10).reverse().forEach(function (r, i, arr) {
        var line = el("div", "a-row"); var m = el("span", "a-row-m"); m.appendChild(el("b", null, "يوم " + r.day));
        m.appendChild(el("small", null, "آخر اليوم: " + (d[2] === "facebook" ? "≈" : "") + n(r.last)));
        line.appendChild(m); line.appendChild(el("span", "a-row-n", (r.views >= 0 ? "+" : "") + n(r.views))); card.appendChild(line);
      });
    });
    card.appendChild(el("p", "a-note", "الزيادة في كل يوم = آخر رقم في اليوم ناقص آخر رقم اليوم اللي قبله. أول يوم (30 نوفمبر) بيبدأ من أول قراءة فيه، ومش كل اليوم. مفيش تفاصيل عن اللي سابوا (unfollow)."));
    main.appendChild(card);
  }

  var weeklyData = null;
  function weeklyCard(main) {
    var card = el("section", "a-card");
    card.appendChild(el("h2", null, "ملخص الأسبوع: إيه نجح وإيه نكرره"));
    var cut = Date.now() - 7 * 86400000;
    var vs = validVids().filter(function (x) { return new Date(x.v.published).getTime() >= cut; });
    var gain = {}; deltas().forEach(function (x) { if (x.t.getTime() >= cut) gain[x.p] = (gain[x.p] || 0) + x.d; });
    var first = histPoints().length ? new Date(histPoints()[0].t).getTime() : null;
    var line = PLATFORMS.map(function (p) { return p.name + " +" + n(gain[p.id] || 0); }).join(" · ");
    card.appendChild(el("p", "a-tip-line", "آخر 7 أيام: " + line));
    var folBits = [["tiktok_followers", "تيك توك", "tiktok"], ["youtube_subscribers", "يوتيوب", "youtube"], ["facebook_followers", "فيسبوك", "facebook"]].map(function (d) {
      var s = followerSeries({ id: d[2], key: d[0] }).filter(function (q) { return q.t >= cut || true; });
      if (s.length < 2) return null; var base = s.filter(function (q) { return q.t <= cut; }); var b = base.length ? base[base.length - 1] : s[0];
      return d[1] + " " + (s[s.length - 1].v - b.v >= 0 ? "+" : "") + n(s[s.length - 1].v - b.v);
    }).filter(Boolean);
    if (folBits.length) card.appendChild(el("p", "a-tip-line", "متابعين: " + folBits.join(" · ")));
    vs.sort(function (a, b) { return (b.v.views || 0) - (a.v.views || 0); });
    if (vs.length) {
      card.appendChild(el("h3", null, "اللي نجح (كرّر فكرته)"));
      vs.slice(0, 3).forEach(function (x) {
        var row = el("div", "a-row"); planChip(card, row, x.p.id); var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(x.v.title))); m.appendChild(el("small", null, x.p.name + " · " + fmtDate(x.v.published))); row.appendChild(m);
        row.appendChild(el("span", "a-row-n", n(x.v.views || 0))); card.appendChild(row);
      });
      if (vs.length > 5) {
        card.appendChild(el("h3", null, "اللي ضعف (راجعه قبل ما نعيده)"));
        vs.slice(-2).forEach(function (x) {
          var row = el("div", "a-row"); planChip(card, row, x.p.id); var m = el("span", "a-row-m"); m.appendChild(el("b", null, cleanTitle(x.v.title))); m.appendChild(el("small", null, x.p.name + " · " + fmtDate(x.v.published))); row.appendChild(m);
          row.appendChild(el("span", "a-row-n", n(x.v.views || 0))); card.appendChild(row);
        });
      }
    }
    card.appendChild(el("p", "a-note", "بيتحسب لوحده من أرقامنا كل ما تفتح الصفحة (آخر 7 أيام)، " + (first ? "والتسجيل بدأ " + fmtDate(new Date(first).toISOString()) + " فالأسبوع ناقص لحد ما تعدّي 7 أيام. " : "") + "وكل أحد بيتحفظ منه نسخة ثابتة في الأرشيف."));
    var hist = weeklyData && weeklyData.weeks ? Object.keys(weeklyData.weeks).sort().reverse() : [];
    if (hist.length) {
      card.appendChild(el("h3", null, "نسخ الأحد المحفوظة"));
      hist.slice(0, 4).forEach(function (k) {
        var w = weeklyData.weeks[k], vg = w.views_gained || {};
        card.appendChild(el("p", "a-arch-r", k + ": فيسبوك +" + n(vg.facebook || 0) + " · تيك توك +" + n(vg.tiktok || 0) + " · يوتيوب +" + n(vg.youtube || 0) + " · " + (w.posts || 0) + " بوست" + (w.top_posts && w.top_posts[0] ? " · الأعلى: " + cleanTitle(w.top_posts[0].title) : "")));
      });
    }
    main.appendChild(card);
  }

  function compareScreen(main) {
    var hero = el("section", "a-hero");
    hero.style.background = "#0e7490";
    hero.appendChild(el("p", "a-hero-ic", "⇄"));
    hero.appendChild(el("p", "a-hero-l", "المنصات"));
    hero.appendChild(el("p", "a-hero-s", "مقارنة بين المنصات، إجمالي فيسبوك اليومي، وأحسن ساعات النشر."));
    main.appendChild(hero);
    if (!loaded().length) { main.appendChild(el("p", "a-err", "لسه بيحمّل…")); return; }
    goalCard(main); paceCard(main); compareChartCard(main); fbDailyCard(main); watchCard(main); followerGrowthCard(main); bestHoursCard(main);
  }

  function todayScreen(main) {
    var hero = el("section", "a-hero");
    hero.style.background = "#ea580c";
    hero.appendChild(el("p", "a-hero-ic", "☀"));
    hero.appendChild(el("p", "a-hero-l", "اليوم"));
    hero.appendChild(el("p", "a-hero-s", "ملخص النهارده، هدف الأسبوع، جدول النشر، والتعليقات."));
    main.appendChild(hero);
    if (!loaded().length) { main.appendChild(el("p", "a-err", "لسه بيحمّل…")); return; }
    alertsCard(main); aboveAvgCard(main); weeklyCard(main); dailySummaryCard(main); weeklyGoalCard(main); bestWorstCard(main); scheduleCard(main); commentsCard(main); healthCard(main);
  }

  function analyticsScreen(main) {
    var plats = loaded();
    var hero = el("section", "a-hero");
    hero.style.background = "#0f766e";
    var hic = el("p", "a-hero-ic");
    hic.innerHTML = ICONS.analytics;
    hero.appendChild(hic);
    hero.appendChild(el("p", "a-hero-l", "تحليلات ونصائح"));
    hero.appendChild(el("p", "a-hero-s", "مبنية على أرقامك الحقيقية. أي حاجة رأي أو توقّع هتلاقيها متعلّم عليها بوضوح."));
    main.appendChild(hero);
    if (!plats.length) { main.appendChild(el("p", "a-err", "لسه بيحمّل…")); return; }

    var all = [];
    plats.forEach(function (p) {
      data[p.id].videos.forEach(function (v) { all.push({ v: v, p: p }); });
    });
    if (!all.length) return;
    var totalViews = all.reduce(function (a, x) { return a + (x.v.views || 0); }, 0);

    milestoneCard(main);
    comparisonCard(main);
    growthCard(main);
    projectionCard(main);

    // ---- top videos overall ----
    var topCard = el("section", "a-card");
    topCard.appendChild(el("h2", null, "أفضل الفيديوهات عندك"));
    all.slice().sort(function (a, b) { return b.v.views - a.v.views; }).slice(0, 7).forEach(function (x, i) {
      var row = el("div", "a-row");
      row.appendChild(el("span", "a-rank", String(i + 1)));
      var chip = el("span", "a-chipic");
      chip.style.background = x.p.color;
      chip.style.color = "#fff";
      chip.innerHTML = ICONS[x.p.id];
      row.appendChild(chip);
      var mid = el("span", "a-row-m");
      mid.appendChild(el("b", null, x.v.title));
      mid.appendChild(el("small", null, x.p.name + " · " + fmtDate(x.v.published)));
      row.appendChild(mid);
      var share = totalViews ? Math.round((x.v.views / totalViews) * 100) : 0;
      var num = el("span", "a-row-n2");
      num.appendChild(el("b", null, n(x.v.views)));
      num.appendChild(el("small", null, share + "% من الإجمالي"));
      row.appendChild(num);
      topCard.appendChild(row);
    });
    main.appendChild(topCard);

    cumulativeCard(main);
    rankingCard(main);

    // ---- timing analysis ----
    var days = {}, bands = {};
    function bandOf(h) { return h < 6 ? "الفجر" : h < 12 ? "الصبح" : h < 17 ? "الضهر" : "بالليل"; }
    all.forEach(function (x) {
      if (new Date(x.v.published) > new Date(Date.now() + 86400000)) return;
      var d = new Date(x.v.published);
      var w = d.toLocaleDateString("ar-EG", { weekday: "long" });
      days[w] = days[w] || { n: 0, views: 0 };
      days[w].n++; days[w].views += x.v.views || 0;
      var b = bandOf(d.getHours());
      bands[b] = bands[b] || { n: 0, views: 0 };
      bands[b].n++; bands[b].views += x.v.views || 0;
    });
    function avg(o) { return o.n ? o.views / o.n : 0; }
    var dayList = Object.keys(days).map(function (k) { return { k: k, o: days[k] }; }).sort(function (a, b) { return avg(b.o) - avg(a.o); });
    var bandList = Object.keys(bands).map(function (k) { return { k: k, o: bands[k] }; }).sort(function (a, b) { return avg(b.o) - avg(a.o); });
    var tCard = el("section", "a-card");
    tCard.appendChild(el("h2", null, "أحسن وقت تنشر فيه"));
    tCard.appendChild(el("h3", null, "حسب اليوم"));
    dayList.forEach(function (d, i) {
      var r = el("div", "a-dayrow" + (i === 0 ? " best" : ""));
      r.appendChild(el("span", null, d.k + (i === 0 ? " 👑" : "")));
      r.appendChild(el("span", null, "متوسط " + n(Math.round(avg(d.o))) + " · " + d.o.n + " فيديو"));
      tCard.appendChild(r);
    });
    tCard.appendChild(el("h3", null, "حسب الساعة"));
    bandList.forEach(function (d, i) {
      var r = el("div", "a-dayrow" + (i === 0 ? " best" : ""));
      r.appendChild(el("span", null, d.k + (i === 0 ? " 👑" : "")));
      r.appendChild(el("span", null, "متوسط " + n(Math.round(avg(d.o))) + " · " + d.o.n + " فيديو"));
      tCard.appendChild(r);
    });
    tCard.appendChild(el("p", "a-note", "متوسط المشاهدات لكل فيديو حسب وقت نشره. العينة لسه صغيرة (" + all.length + " فيديو) — الرقم هيدقّق كل ما تنشر أكتر."));
    main.appendChild(tCard);

    // ---- what wins ----
    var groups = {};
    all.forEach(function (x) {
      var tok = (x.v.title || "").trim().split(/\s+/)[0].replace(/[^\u0621-\u064A]/g, "");
      if (tok.length < 3) tok = x.v.title;
      groups[tok] = groups[tok] || { n: 0, views: 0 };
      groups[tok].n++; groups[tok].views += x.v.views || 0;
    });
    var series = Object.keys(groups).map(function (k) { return { k: k, o: groups[k] }; })
      .filter(function (g) { return g.o.n >= 2; })
      .sort(function (a, b) { return b.o.views - a.o.views; });
    var inSeries = series.reduce(function (a, g) { return a + g.o.n; }, 0);
    var seriesViews = series.reduce(function (a, g) { return a + g.o.views; }, 0);
    var otherN = all.length - inSeries, otherV = totalViews - seriesViews;

    var wCard = el("section", "a-card");
    wCard.appendChild(el("h2", null, "إيه اللي بيكسب عندك"));
    function tip(text, tag) {
      var d = el("div", "a-tip");
      d.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      b.textContent = text + " ";
      if (tag) { var t = el("span", "a-tag", tag); b.appendChild(t); }
      d.appendChild(b);
      wCard.appendChild(d);
    }
    if (series.length && otherN) {
      tip("السلاسل زي «" + series[0].k + "» بتكسب: " + series[0].o.n + " فيديو جابوا " + n(series[0].o.views) +
        " مشاهدة (متوسط " + n(Math.round(series[0].o.views / series[0].o.n)) + " للفيديو، مقابل " +
        n(Math.round(otherV / otherN)) + " للفيديوهات اللي لوحدها). الناس بتحب الحكاية المتكملة.", "استنتاج");
    } else if (series.length) {
      tip("كل المحتوى تقريبا سلاسل — «" + series[0].k + "» الأعلى بـ " + n(series[0].o.views) + " مشاهدة.", "استنتاج");
    }
    var pAvg = plats.map(function (p) {
      var vs = data[p.id].videos;
      return { p: p, a: vs.length ? sum(data[p.id]) / vs.length : 0 };
    }).sort(function (a, b) { return b.a - a.a; });
    tip("أعلى متوسط للفيديو عندك على " + pAvg[0].p.name + " (" + n(Math.round(pAvg[0].a)) +
      ")، بعده " + pAvg[1].p.name + " (" + n(Math.round(pAvg[1].a)) + ")، وآخرهم " + pAvg[2].p.name +
      " (" + n(Math.round(pAvg[2].a)) + ").", "أرقام");
    var pts = histPoints();
    if (pts.length >= 2) {
      var g = pts[pts.length - 1].total - pts[0].total;
      if (g > 0) tip("إجمالي المشاهدات بيزيد: +" + n(g) + " من " + fmtTime(pts[0].t) + " لحد " + fmtTime(pts[pts.length - 1].t) + ".", "أرقام");
    }
    main.appendChild(wCard);

    // ---- tips ----
    var tipsCard = el("section", "a-card");
    tipsCard.appendChild(el("h2", null, "نصائح عملية"));
    function tip2(text, tag) {
      var d = el("div", "a-tip");
      d.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      b.textContent = text + " ";
      if (tag) { var t = el("span", "a-tag", tag); b.appendChild(t); }
      d.appendChild(b);
      tipsCard.appendChild(d);
    }
    if (dayList.length) tip2("ركّز النشر يوم " + dayList[0].k + " — فيديوهاتك اللي نزلت فيه متوسطها " + n(Math.round(avg(dayList[0].o))) + " مشاهدة، الأعلى عندك.", "من أرقامك");
    if (bandList.length) tip2("نزّل " + bandList[0].k + " — ده التوقيت اللي جاب أعلى متوسط (" + n(Math.round(avg(bandList[0].o))) + " لكل فيديو).", "من أرقامك");
    var top1 = all.slice().sort(function (a, b) { return b.v.views - a.v.views; })[0];
    tip2("اللي كسب على منصة انشره على التلاتة — «" + top1.v.title + "» جاب " + n(top1.v.views) + " على " + top1.p.name + ". نفس الفكرة على باقي المنصات بتزوّد وصولك ببلاش.", "من أرقامك");
    tip2("حافظ على إيقاع النشر الثابت — الأرقام لسه بتتجمّع، وكل ما البيانات تكتر النصايح هنا هتبقى أدق.", "رأي");
    main.appendChild(tipsCard);

    // ---- repeat with a twist ----
    var rCard = el("section", "a-card");
    rCard.appendChild(el("h2", null, "كرّرها بشكل جديد"));
    rCard.appendChild(el("p", "a-note", "أعلى فيديوهاتك — وإزاي تاخد نفس النجاح بفكرة جديدة."));
    all.slice().sort(function (a, b) { return b.v.views - a.v.views; }).slice(0, 3).forEach(function (x) {
      var share = totalViews ? Math.round((x.v.views / totalViews) * 100) : 0;
      var isSeries = /الجزء|جزء|من [0-9٣-٩]/.test(x.v.title);
      var d = el("div", "a-tip");
      d.appendChild(el("span", "a-tip-dot"));
      var b = el("span", null);
      var head = el("b", null, "«" + x.v.title + "» — " + n(x.v.views) + " مشاهدة (" + share + "% من إجماليك)");
      b.appendChild(head);
      b.appendChild(document.createElement("br"));
      var idea = isSeries
        ? "الجمهور مستني التكملة — انشر الجزء الجاي في نفس توقيت أعلى جزء، أو لفّ الحكاية من وجهة نظر شخصية تانية."
        : "لفّ نفس الفكرة بزاوية جديدة: غيّر الموقف أو البطل أو النهاية، واحتفظ بنفس أسلوب العنوان اللي شدّ الناس.";
      var sp = el("span", null);
      sp.textContent = idea + " ";
      sp.appendChild(el("span", "a-tag", "فكرة مقترحة"));
      b.appendChild(sp);
      d.appendChild(b);
      rCard.appendChild(d);
    });
    main.appendChild(rCard);
  }

  function route() { return location.hash.replace(/^#/, "") || "/"; }

  function render() {
    var main = document.getElementById("main");
    main.textContent = "";
    var r = route();
    document.querySelectorAll(".a-tabs a").forEach(function (a) {
      if (a.getAttribute("data-route") === r) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (r === "/") overview(main);
    else if (r === "/analytics") analyticsScreen(main);
    else if (r === "/insights") insightsScreen(main);
    else if (r === "/today") todayScreen(main);
    else if (r === "/plan") planScreen(main);
    else if (r === "/compare") compareScreen(main);
    else if (r === "/archive") archiveScreen(main);
    else {
      var p = PLATFORMS.filter(function (x) { return "/" + x.id === r; })[0];
      if (p) platformScreen(main, p);
      else { location.hash = "#/"; return; }
    }
    var cur = document.querySelector(".a-tabs a[aria-current]"); if (cur && cur.scrollIntoView) cur.scrollIntoView({ inline: "center", block: "nearest" });
    tickSub();
    if (failed.length) {
      main.insertBefore(el("p", "a-err", "مش قادر أجيب: " + failed.join("، ")), main.firstChild);
    }
  }

  function load() {
    failed = [];
    var jobs = PLATFORMS.map(function (p) {
      return fetch("data/" + p.id + ".json?ts=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(p.id); return r.json(); })
        .then(function (j) { data[p.id] = j; })
        .catch(function () { failed.push(p.name); });
    });
    jobs.push(
      fetch("data/archive/weekly.json?ts=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { weeklyData = j; }).catch(function () {})
    );
    jobs.push(
      fetch("data/history.json?ts=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("h"); return r.json(); })
        .then(function (j) { history = j; })
        .catch(function () { history = null; })
    );
    ["schedule", "comments", "goals", "plan"].forEach(function (nm) {
      jobs.push(
        fetch("data/" + nm + ".json?ts=" + Date.now(), { cache: "no-store" })
          .then(function (r) { if (!r.ok) throw new Error(nm); return r.json(); })
          .then(function (j) { extra[nm] = j; })
          .catch(function () {})
      );
    });
    jobs.push(
      fetch("data/videos_history.json?ts=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("v"); return r.json(); })
        .then(function (j) { vhist = j; })
        .catch(function () {})
    );
    jobs.push(
      fetch("data/backfill.json?ts=" + Date.now(), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("b"); return r.json(); })
        .then(function (j) { backfill = j; })
        .catch(function () {})
    );
    return Promise.all(jobs).then(function () {
      lastLoad = new Date();
      var sy = window.scrollY, st = document.getElementById("main").scrollTop;
      render();
      window.scrollTo(0, sy); document.getElementById("main").scrollTop = st;
      applyLive();
    });
  }

  // brand icons in the tab bar
  document.querySelectorAll(".a-tabs a").forEach(function (a) {
    var r = a.getAttribute("data-route");
    var id = r === "/" ? "home" : r.slice(1);
    var s = a.querySelector("span");
    if (s && ICONS[id]) s.innerHTML = ICONS[id];
  });

  window.addEventListener("hashchange", render);
  load();
  setInterval(load, REFRESH_MS);
  setInterval(tickSub, 1000);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
