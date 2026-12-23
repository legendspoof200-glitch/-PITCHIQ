/* PitchIQ FotMob Analysis Controller — Past Match Centre, Player Stats & Thermal Canvas Heatmaps */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var FM = window.PITCHIQ_FOTMOB_DATA;

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shield(code, size) {
    if (window.PitchIQShared && window.PitchIQShared.shieldSVG) {
      return window.PitchIQShared.shieldSVG(code, size);
    }
    var c = (DATA.clubs && DATA.clubs[code]) || { color: "#334155", color2: "#ffffff" };
    var sz = size || 26;
    return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="' + c.color + '"/><text x="18" y="22" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">' + esc(code) + '</text></svg>';
  }

  function compTag(comp) {
    if (comp === "PL") return '<span class="tag tag-pl">Premier League</span>';
    if (comp === "LL") return '<span class="tag tag-ll">La Liga</span>';
    if (comp === "UCL") return '<span class="tag tag-ucl">Champions League</span>';
    return '<span class="tag tag-neutral">' + esc(comp) + '</span>';
  }

  function ratingClass(r) {
    if (r >= 8.5) return "fm-r-star";
    if (r >= 7.8) return "fm-r-high";
    if (r >= 7.0) return "fm-r-good";
    if (r >= 6.3) return "fm-r-mid";
    return "fm-r-low";
  }

  function ratingColor(r) {
    if (r >= 8.5) return "#38bdf8";
    if (r >= 7.8) return "#10b981";
    if (r >= 7.0) return "#22c55e";
    if (r >= 6.3) return "#f59e0b";
    return "#ef4444";
  }

  function posLabel(pos) {
    if (pos === "FW") return "Forward";
    if (pos === "MID") return "Midfielder";
    if (pos === "DEF") return "Defender";
    if (pos === "GK") return "Goalkeeper";
    return pos;
  }

  /* ===================== HTML5 CANVAS THERMAL HEATMAP ENGINE ===================== */
  var HeatmapEngine = (function () {
    var LUT = null;

    function buildLUT() {
      var c = document.createElement("canvas");
      c.width = 256;
      c.height = 1;
      var ctx = c.getContext("2d");
      var g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0.00, "rgba(16, 185, 129, 0)");
      g.addColorStop(0.18, "rgba(16, 185, 129, 0.36)");
      g.addColorStop(0.42, "rgba(163, 230, 53, 0.65)");
      g.addColorStop(0.64, "rgba(250, 204, 21, 0.80)");
      g.addColorStop(0.82, "rgba(249, 115, 22, 0.90)");
      g.addColorStop(1.00, "rgba(239, 68, 68, 0.96)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 1);
      return ctx.getImageData(0, 0, 256, 1).data;
    }

    function hashSeed(str) {
      var h = 2166136261;
      for (var i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) || 1337;
    }

    function mulberry32(seed) {
      var a = seed >>> 0;
      return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function randGauss(rng) {
      var u = 0, v = 0;
      while (u === 0) u = rng();
      while (v === 0) v = rng();
      return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }

    function generatePoints(zones, seedKey, layerMode, count) {
      var rng = mulberry32(hashSeed(seedKey + "_" + (layerMode || "all")));
      var list = (zones || []).slice();
      if (layerMode && layerMode !== "all") {
        var filtered = list.filter(function (z) { return z.t === layerMode; });
        if (filtered.length) list = filtered;
      }
      if (!list.length) {
        list = [{ x: 50, y: 50, sx: 18, sy: 18, w: 1 }];
      }
      var totalW = list.reduce(function (acc, z) { return acc + (z.w || 1); }, 0) || 1;
      var n = count || 180;
      var pts = [];
      for (var i = 0; i < n; i++) {
        var r = rng() * totalW;
        var pick = list[0];
        for (var j = 0; j < list.length; j++) {
          r -= (list[j].w || 1);
          if (r <= 0) { pick = list[j]; break; }
        }
        var px = pick.x + randGauss(rng) * (pick.sx || 10) * 0.72;
        var py = pick.y + randGauss(rng) * (pick.sy || 10) * 0.72;
        px = Math.max(3, Math.min(97, px));
        py = Math.max(4, Math.min(96, py));
        pts.push({ x: px, y: py, w: (pick.w || 1) * (0.75 + rng() * 0.5) });
      }
      return pts;
    }

    function computeZoneStats(points) {
      var def3 = 0, mid3 = 0, att3 = 0, leftC = 0, centerC = 0, rightC = 0;
      var sumX = 0, sumY = 0, tot = Math.max(1, points.length);
      points.forEach(function (p) {
        sumX += p.x;
        sumY += p.y;
        if (p.x < 33.33) def3++;
        else if (p.x < 66.67) mid3++;
        else att3++;
        if (p.y < 33.33) leftC++;
        else if (p.y < 66.67) centerC++;
        else rightC++;
      });
      return {
        defPct: Math.round((def3 / tot) * 100),
        midPct: Math.round((mid3 / tot) * 100),
        attPct: Math.round((att3 / tot) * 100),
        leftPct: Math.round((leftC / tot) * 100),
        centerPct: Math.round((centerC / tot) * 100),
        rightPct: Math.round((rightC / tot) * 100),
        avgX: sumX / tot,
        avgY: sumY / tot,
        touches: points.length
      };
    }

    function drawPitch(ctx, w, h, pad) {
      var pw = w - pad * 2;
      var ph = h - pad * 2;
      ctx.fillStyle = "#0a2219";
      ctx.fillRect(0, 0, w, h);

      var stripes = 10;
      for (var i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#0f3325" : "#0c2b1f";
        ctx.fillRect(pad + (pw / stripes) * i, pad, pw / stripes + 0.5, ph);
      }

      ctx.strokeStyle = "rgba(236, 253, 245, 0.48)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(pad, pad, pw, ph);

      // Halfway line & center circle
      ctx.beginPath();
      ctx.moveTo(pad + pw / 2, pad);
      ctx.lineTo(pad + pw / 2, pad + ph);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pad + pw / 2, pad + ph / 2, ph * 0.14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pad + pw / 2, pad + ph / 2, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(236, 253, 245, 0.65)";
      ctx.fill();

      // Penalty areas & six-yard boxes
      var penW = pw * 0.155, penH = ph * 0.56;
      var sixW = pw * 0.055, sixH = ph * 0.27;
      ctx.strokeRect(pad, pad + (ph - penH) / 2, penW, penH);
      ctx.strokeRect(pad + pw - penW, pad + (ph - penH) / 2, penW, penH);
      ctx.strokeRect(pad, pad + (ph - sixH) / 2, sixW, sixH);
      ctx.strokeRect(pad + pw - sixW, pad + (ph - sixH) / 2, sixW, sixH);

      // Penalty arcs
      ctx.beginPath();
      ctx.arc(pad + pw * 0.105, pad + ph / 2, ph * 0.12, -0.68, 0.68);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pad + pw * 0.895, pad + ph / 2, ph * 0.12, Math.PI - 0.68, Math.PI + 0.68);
      ctx.stroke();

      // Goalposts
      var goalH = ph * 0.13;
      ctx.strokeStyle = "rgba(255,255,255,0.72)";
      ctx.strokeRect(pad - 6, pad + (ph - goalH) / 2, 6, goalH);
      ctx.strokeRect(pad + pw, pad + (ph - goalH) / 2, 6, goalH);
    }

    function render(canvas, points, opts) {
      if (!canvas || !canvas.getContext) return null;
      if (!LUT) LUT = buildLUT();
      opts = opts || {};
      var w = canvas.width;
      var h = canvas.height;
      var pad = 20;
      var pw = w - pad * 2;
      var ph = h - pad * 2;
      var ctx = canvas.getContext("2d");

      drawPitch(ctx, w, h, pad);

      // Offscreen density accumulator
      var off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      var octx = off.getContext("2d");
      var radius = opts.radius || Math.max(20, Math.round(pw * 0.068));

      (points || []).forEach(function (pt) {
        var px = pad + (pt.x / 100) * pw;
        var py = pad + (pt.y / 100) * ph;
        var a = Math.min(0.24, 0.10 * (pt.w || 1));
        var g = octx.createRadialGradient(px, py, 0, px, py, radius);
        g.addColorStop(0, "rgba(0,0,0," + a + ")");
        g.addColorStop(0.55, "rgba(0,0,0," + (a * 0.45) + ")");
        g.addColorStop(1, "rgba(0,0,0,0)");
        octx.fillStyle = g;
        octx.beginPath();
        octx.arc(px, py, radius, 0, Math.PI * 2);
        octx.fill();
      });

      var img = octx.getImageData(0, 0, w, h);
      var d = img.data;
      var maxAlpha = 1;
      for (var k = 3; k < d.length; k += 4) {
        if (d[k] > maxAlpha) maxAlpha = d[k];
      }
      var norm = 255 / Math.max(48, maxAlpha);
      for (var i = 0; i < d.length; i += 4) {
        var raw = d[i + 3];
        if (raw > 4) {
          var idx = Math.min(255, Math.round(raw * norm)) * 4;
          d[i] = LUT[idx];
          d[i + 1] = LUT[idx + 1];
          d[i + 2] = LUT[idx + 2];
          d[i + 3] = LUT[idx + 3];
        } else {
          d[i + 3] = 0;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.drawImage(off, 0, 0);

      var stats = computeZoneStats(points || []);

      // Optional 3x3 Tactical Grid
      if (opts.showGrid) {
        ctx.save();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1;
        for (var g1 = 1; g1 <= 2; g1++) {
          ctx.beginPath();
          ctx.moveTo(pad + (pw * g1) / 3, pad);
          ctx.lineTo(pad + (pw * g1) / 3, pad + ph);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(pad, pad + (ph * g1) / 3);
          ctx.lineTo(pad + pw, pad + (ph * g1) / 3);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.font = "700 11px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("DEF " + stats.defPct + "%", pad + pw * 0.167, pad + 15);
        ctx.fillText("MID " + stats.midPct + "%", pad + pw * 0.500, pad + 15);
        ctx.fillText("ATT " + stats.attPct + "%", pad + pw * 0.833, pad + 15);
        ctx.restore();
      }

      // Optional individual touch markers
      if (opts.showTouches) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
        (points || []).forEach(function (pt) {
          ctx.beginPath();
          ctx.arc(pad + (pt.x / 100) * pw, pad + (pt.y / 100) * ph, 2.1, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Average position marker
      if (opts.showAverage !== false && points && points.length) {
        var ax = pad + (stats.avgX / 100) * pw;
        var ay = pad + (stats.avgY / 100) * ph;
        ctx.beginPath();
        ctx.arc(ax, ay, 11, 0, Math.PI * 2);
        ctx.fillStyle = opts.badgeColor || "#ffffff";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#0b0e14";
        ctx.stroke();
        ctx.fillStyle = opts.badgeText || "#0b0e14";
        ctx.font = "800 10px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(opts.badgeLabel || "AVG", ax, ay + 0.5);
      }

      // Attack direction footer label
      ctx.fillStyle = "rgba(236, 253, 245, 0.72)";
      ctx.font = "600 10px Inter, Arial, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(opts.attackLabel || "Direction of Attack \u2192", pad + pw, h - 5);

      return stats;
    }

    function downloadPNG(canvas, filename) {
      if (!canvas) return;
      var url = canvas.toDataURL("image/png");
      var a = document.createElement("a");
      a.href = url;
      a.download = filename || "pitchiq-heatmap.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }

    return {
      generatePoints: generatePoints,
      render: render,
      downloadPNG: downloadPNG
    };
  })();

  window.PitchIQHeatmap = HeatmapEngine;

  /* ===================== FOTMOB MODULE STATE ===================== */
  var fmState = {
    // Past Matches
    pmComp: "ALL",
    pmClub: "ALL",
    pmSearch: "",
    pmSort: "date",
    pmFavOnly: false,
    pmPage: 1,
    pmPageSize: 15,
    selectedMatchId: FM.pastMatches[0] ? FM.pastMatches[0].id : null,
    pmTab: "overview",
    pmHeatTarget: "home",
    pmHeatTouches: false,
    pmHeatGrid: true,

    // Players
    plComp: "ALL",
    plPos: "ALL",
    plClub: "ALL",
    plSearch: "",
    plSort: "rating",
    plFavOnly: false,
    plAwardsOpen: false,
    selectedPlayerId: FM.players[0] ? FM.players[0].id : null,
    comparePlayerId: "",
    plHeatLayer: "all",
    plHeatTouches: false,
    plHeatGrid: true,
    plHeatAvg: true
  };

  function getMatchById(id) {
    for (var i = 0; i < FM.pastMatches.length; i++) {
      if (FM.pastMatches[i].id === id) return FM.pastMatches[i];
    }
    return FM.pastMatches[0];
  }

  function getPlayerById(id) {
    for (var i = 0; i < FM.players.length; i++) {
      if (FM.players[i].id === id) return FM.players[i];
    }
    return FM.players[0];
  }

  /* ===================== VIEW A: PAST MATCH ANALYSIS ===================== */
  function populatePastClubs() {
    var sel = document.getElementById("pm-club-filter");
    if (!sel || sel.options.length > 1) return;
    var seen = {};
    FM.pastMatches.forEach(function (m) { seen[m.home] = true; seen[m.away] = true; });
    Object.keys(seen).map(function (c) { return DATA.clubs[c]; }).filter(Boolean).sort(function (a, b) {
      return a.name.localeCompare(b.name);
    }).forEach(function (cl) {
      var o = document.createElement("option");
      o.value = cl.code;
      o.textContent = cl.name;
      sel.appendChild(o);
    });
  }

  function getFilteredPastMatches() {
    var q = fmState.pmSearch.trim().toLowerCase();
    var now = new Date();
    var todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    var list = FM.pastMatches.filter(function (m) {
      if (!m || !m.date) return false;
      var dp = m.date.split("-").map(Number);
      if (dp.length === 3 && dp[0] && dp[1] && dp[2]) {
        if (new Date(dp[0], dp[1] - 1, dp[2], 0, 0, 0, 0).getTime() > todayEnd) return false;
      }
      var compMatch = fmState.pmComp === "ALL" || m.comp === fmState.pmComp;
      if (!compMatch) return false;
      if (fmState.pmClub !== "ALL" && m.home !== fmState.pmClub && m.away !== fmState.pmClub) return false;
      if (fmState.pmFavOnly && window.PitchIQV7 && !window.PitchIQV7.isClubFav(m.home) && !window.PitchIQV7.isClubFav(m.away)) return false;
      if (q) {
        var hn = (DATA.clubs[m.home] ? DATA.clubs[m.home].name : m.home).toLowerCase();
        var an = (DATA.clubs[m.away] ? DATA.clubs[m.away].name : m.away).toLowerCase();
        var motm = (m.motm && m.motm.name || "").toLowerCase();
        var vn = (m.venue || "").toLowerCase();
        if (hn.indexOf(q) < 0 && an.indexOf(q) < 0 && motm.indexOf(q) < 0 && vn.indexOf(q) < 0) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (fmState.pmSort === "goals") return (b.hs + b.as) - (a.hs + a.as);
      if (fmState.pmSort === "rating") return (b.motm.rating || 0) - (a.motm.rating || 0);
      return b.date.localeCompare(a.date);
    });
    return list;
  }

  function renderPastList() {
    var el = document.getElementById("pm-list");
    var pagEl = document.getElementById("pm-pagination");
    var countEl = document.getElementById("pm-count-kpi");
    if (!el) return;
    var items = getFilteredPastMatches();
    if (countEl) countEl.textContent = String(items.length);

    var totalPages = Math.max(1, Math.ceil(items.length / fmState.pmPageSize));
    if (fmState.pmPage > totalPages) fmState.pmPage = totalPages;
    var start = (fmState.pmPage - 1) * fmState.pmPageSize;
    var slice = items.slice(start, start + fmState.pmPageSize);

    if (!slice.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);padding:26px;">No completed matches match your current filters.</div>';
      if (pagEl) pagEl.innerHTML = "";
      return;
    }

    el.innerHTML = slice.map(function (m) {
      var h = DATA.clubs[m.home], a = DATA.clubs[m.away];
      var selCls = m.id === fmState.selectedMatchId ? " selected" : "";
      var totalXG = (m.stats.xg[0] + m.stats.xg[1]).toFixed(2);
      return '<div class="fx-card' + selCls + '" data-pm-id="' + esc(m.id) + '">' +
        '<div class="fx-meta">' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            compTag(m.comp) +
            '<span>' + esc(window.PitchIQEngine && window.PitchIQEngine.formatRoundLabel ? window.PitchIQEngine.formatRoundLabel(m.comp, m.round) : ('Round ' + m.round)) + '</span>' +
            '<span class="tag tag-ft">Full Time</span>' +
            (m.liveFed ? '<span class="tag tag-override">Live Fed</span>' : '') +
          '</div>' +
          '<span>' + esc(m.date) + ' &bull; HT ' + esc(m.ht) + '</span>' +
        '</div>' +
        '<div class="fx-row">' +
          '<div class="team-cell">' + shield(m.home, 26) + '<span class="team-name">' + esc(h.name) + '</span></div>' +
          '<div class="score-pill fm-final-score">' + m.hs + ' - ' + m.as + '</div>' +
          '<div class="team-cell away"><span class="team-name">' + esc(a.name) + '</span>' + shield(m.away, 26) + '</div>' +
        '</div>' +
        '<div class="fx-foot" style="margin-top:9px;">' +
          '<span>xG ' + m.stats.xg[0].toFixed(2) + ' - ' + m.stats.xg[1].toFixed(2) + ' (Total ' + totalXG + ') &bull; Poss ' + m.stats.poss[0] + '% / ' + m.stats.poss[1] + '%</span>' +
          '<span style="display:inline-flex;align-items:center;gap:5px;">MOTM: <strong>' + esc(m.motm.name) + '</strong> <span class="fm-rating ' + ratingClass(m.motm.rating) + '">' + m.motm.rating.toFixed(1) + '</span></span>' +
        '</div>' +
      '</div>';
    }).join("");

    el.querySelectorAll("[data-pm-id]").forEach(function (card) {
      card.addEventListener("click", function () {
        fmState.selectedMatchId = card.getAttribute("data-pm-id");
        fmState.pmHeatTarget = "home";
        renderPastList();
        renderPastInspector();
      });
    });

    if (pagEl) {
      pagEl.innerHTML =
        '<button class="btn-ghost" id="pm-pg-prev"' + (fmState.pmPage <= 1 ? ' disabled' : '') + '>Previous</button>' +
        '<span>Page <strong>' + fmState.pmPage + '</strong> of <strong>' + totalPages + '</strong> (' + items.length + ' completed matches)</span>' +
        '<button class="btn-ghost" id="pm-pg-next"' + (fmState.pmPage >= totalPages ? ' disabled' : '') + '>Next</button>';
      var prevB = document.getElementById("pm-pg-prev");
      var nextB = document.getElementById("pm-pg-next");
      if (prevB) prevB.addEventListener("click", function () { if (fmState.pmPage > 1) { fmState.pmPage--; renderPastList(); } });
      if (nextB) nextB.addEventListener("click", function () { if (fmState.pmPage < totalPages) { fmState.pmPage++; renderPastList(); } });
    }
  }

  function buildMomentumSVG(momentum, homeCode, awayCode) {
    var W = 440, H = 110, midY = H / 2, barW = 18, gap = 5;
    var startX = 16;
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;background:var(--bg-input);border-radius:10px;border:1px solid var(--border);">';
    svg += '<line x1="10" y1="' + midY + '" x2="' + (W - 10) + '" y2="' + midY + '" stroke="var(--border)" stroke-width="1.2"/>';
    svg += '<line x1="' + (W / 2) + '" y1="8" x2="' + (W / 2) + '" y2="' + (H - 8) + '" stroke="var(--border)" stroke-dasharray="3 3"/>';
    (momentum || []).forEach(function (val, idx) {
      var x = startX + idx * (barW + gap);
      var mag = Math.min(40, Math.abs(val));
      var bh = Math.max(4, (mag / 40) * (midY - 12));
      var y = val >= 0 ? (midY - bh) : midY;
      var fill = val >= 0 ? "var(--win)" : "var(--accent)";
      svg += '<rect x="' + x + '" y="' + y.toFixed(1) + '" width="' + barW + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + fill + '" opacity="0.88"/>';
    });
    svg += '<text x="14" y="15" font-size="9.5" font-weight="700" fill="var(--win)">' + esc(homeCode) + ' Momentum</text>';
    svg += '<text x="14" y="' + (H - 6) + '" font-size="9.5" font-weight="700" fill="var(--accent)">' + esc(awayCode) + ' Momentum</text>';
    svg += '<text x="' + (W / 2) + '" y="14" text-anchor="middle" font-size="9" fill="var(--text-dim)">HT (45\')</text>';
    svg += '<text x="' + (W - 12) + '" y="14" text-anchor="end" font-size="9" fill="var(--text-dim)">90\'</text>';
    svg += '</svg>';
    return svg;
  }

  function buildShotMapSVG(m) {
    var W = 440, H = 250, pad = 16;
    var pw = W - pad * 2, ph = H - pad * 2;
    var hClub = DATA.clubs[m.home], aClub = DATA.clubs[m.away];
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;border-radius:10px;border:1px solid var(--border);background:#0c2b1f;">';
    // Pitch markings
    svg += '<rect x="' + pad + '" y="' + pad + '" width="' + pw + '" height="' + ph + '" fill="#0f3325" stroke="rgba(236,253,245,0.45)" stroke-width="1.4"/>';
    svg += '<line x1="' + (pad + pw / 2) + '" y1="' + pad + '" x2="' + (pad + pw / 2) + '" y2="' + (pad + ph) + '" stroke="rgba(236,253,245,0.4)" stroke-width="1.2"/>';
    svg += '<circle cx="' + (pad + pw / 2) + '" cy="' + (pad + ph / 2) + '" r="' + (ph * 0.14).toFixed(1) + '" fill="none" stroke="rgba(236,253,245,0.4)" stroke-width="1.2"/>';
    // Penalty boxes
    var penW = pw * 0.16, penH = ph * 0.56;
    svg += '<rect x="' + pad + '" y="' + (pad + (ph - penH) / 2).toFixed(1) + '" width="' + penW.toFixed(1) + '" height="' + penH.toFixed(1) + '" fill="none" stroke="rgba(236,253,245,0.4)" stroke-width="1.2"/>';
    svg += '<rect x="' + (pad + pw - penW).toFixed(1) + '" y="' + (pad + (ph - penH) / 2).toFixed(1) + '" width="' + penW.toFixed(1) + '" height="' + penH.toFixed(1) + '" fill="none" stroke="rgba(236,253,245,0.4)" stroke-width="1.2"/>';

    svg += '<text x="' + (pad + 6) + '" y="' + (pad + 13) + '" font-size="9.5" font-weight="700" fill="#93c5fd">' + esc(aClub.code) + ' Shots \u2190</text>';
    svg += '<text x="' + (pad + pw - 6) + '" y="' + (pad + 13) + '" text-anchor="end" font-size="9.5" font-weight="700" fill="#6ee7b7">\u2192 ' + esc(hClub.code) + ' Shots</text>';

    (m.shots || []).forEach(function (s) {
      // Home attacks right (x stays as-is), Away attacks left (mirror x)
      var sxPct = s.team === "home" ? s.x : (100 - s.x);
      var syPct = s.team === "home" ? s.y : (100 - s.y);
      var cx = pad + (sxPct / 100) * pw;
      var cy = pad + (syPct / 100) * ph;
      var rad = Math.max(5, Math.min(13, 4 + s.xg * 14));
      var col = s.team === "home" ? "#10b981" : "#3b82f6";
      var tip = s.min + " " + s.player + " (" + s.out.toUpperCase() + ", xG " + s.xg.toFixed(2) + ")";
      if (s.out === "goal") {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rad.toFixed(1) + '" fill="#facc15" stroke="#0b0e14" stroke-width="2"><title>' + esc(tip) + '</title></circle>';
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (rad * 0.42).toFixed(1) + '" fill="' + col + '"><title>' + esc(tip) + '</title></circle>';
      } else if (s.out === "saved") {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rad.toFixed(1) + '" fill="' + col + '" fill-opacity="0.72" stroke="#ffffff" stroke-width="1.6"><title>' + esc(tip) + '</title></circle>';
      } else {
        svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rad.toFixed(1) + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-dasharray="2 2"><title>' + esc(tip) + '</title></circle>';
      }
    });
    svg += '</svg>';
    return svg;
  }

  function buildFormationPitchHTML(m) {
    if ((!m.lineups.homeXI || !m.lineups.homeXI.length) && (!m.lineups.awayXI || !m.lineups.awayXI.length)) return '<div class="card" style="text-align:center;color:var(--text-muted);padding:20px;">Starting eleven lineups will fill automatically on the next 6-hour GitHub Actions summary sync (or click <strong>Live Sync &amp; Feed</strong> to pull them now).</div>';
    var h = DATA.clubs[m.home], a = DATA.clubs[m.away];
    var hNodes = (m.lineups.homeXI || []).map(function (pl) {
      var leftPct = (pl.x * 0.48 + 2).toFixed(1);
      var topPct = pl.y.toFixed(1);
      var clickAttr = pl.pid ? ' data-jump-player="' + esc(pl.pid) + '" style="left:' + leftPct + '%;top:' + topPct + '%;cursor:pointer;"' : ' style="left:' + leftPct + '%;top:' + topPct + '%;"';
      return '<div class="fm-pitch-node"' + clickAttr + ' title="' + esc(pl.name) + ' (' + esc(pl.pos) + ') - Rating ' + pl.r.toFixed(1) + '">' +
        '<div class="fm-node-dot" style="background:' + h.color + ';border-color:' + ratingColor(pl.r) + ';">' + pl.r.toFixed(1) + '</div>' +
        '<div class="fm-node-name">' + esc(pl.name) + (pl.pid ? ' &#8599;' : '') + '</div>' +
      '</div>';
    }).join("");

    var aNodes = (m.lineups.awayXI || []).map(function (pl) {
      var leftPct = (50 + (pl.x - 10) * 0.50).toFixed(1);
      var topPct = pl.y.toFixed(1);
      var clickAttr = pl.pid ? ' data-jump-player="' + esc(pl.pid) + '" style="left:' + leftPct + '%;top:' + topPct + '%;cursor:pointer;"' : ' style="left:' + leftPct + '%;top:' + topPct + '%;"';
      return '<div class="fm-pitch-node"' + clickAttr + ' title="' + esc(pl.name) + ' (' + esc(pl.pos) + ') - Rating ' + pl.r.toFixed(1) + '">' +
        '<div class="fm-node-dot" style="background:' + a.color + ';border-color:' + ratingColor(pl.r) + ';">' + pl.r.toFixed(1) + '</div>' +
        '<div class="fm-node-name">' + esc(pl.name) + (pl.pid ? ' &#8599;' : '') + '</div>' +
      '</div>';
    }).join("");

    return '<div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-muted);margin-bottom:6px;">' +
        '<span><strong>' + esc(h.name) + '</strong> (' + esc(m.lineups.homeForm) + ')</span>' +
        '<span><strong>' + esc(a.name) + '</strong> (' + esc(m.lineups.awayForm) + ')</span>' +
      '</div>' +
      '<div class="fm-formation-pitch">' +
        '<div class="fm-pitch-halfline"></div>' +
        '<div class="fm-pitch-circle"></div>' +
        hNodes + aNodes +
      '</div>' +
      '<div style="font-size:11px;color:var(--text-dim);margin-top:7px;">Players marked with &#8599; have full season stats &amp; thermal heatmaps — click any badge to inspect them.</div>';
  }

  function renderPastInspector() {
    var box = document.getElementById("pm-inspector");
    if (!box) return;
    var m = getMatchById(fmState.selectedMatchId);
    if (!m) return;
    var h = DATA.clubs[m.home], a = DATA.clubs[m.away];

    // Collect profiled players participating in this match for the Match Heatmap selector
    var matchPlayers = [];
    (m.lineups.homeXI || []).concat(m.lineups.awayXI || []).forEach(function (pl) {
      if (pl.pid) {
        var full = getPlayerById(pl.pid);
        if (full) matchPlayers.push(full);
      }
    });

    var tabHtml = "";
    if (fmState.pmTab === "overview") {
      tabHtml =
        '<div class="fm-motm-box">' +
          '<div>' +
            '<div style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted);font-weight:700;">FotMob Player of the Match</div>' +
            '<div style="font-size:15px;font-weight:800;margin:2px 0;">' + esc(m.motm.name) + ' <span style="font-size:12px;color:var(--text-muted);font-weight:600;">(' + esc((DATA.clubs[m.motm.club] && DATA.clubs[m.motm.club].name) || m.motm.club) + ')</span></div>' +
            '<div style="font-size:11.5px;color:var(--text-muted);">' + esc(m.motm.summary) + '</div>' +
          '</div>' +
          '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;">' +
            '<span class="fm-rating fm-rating-lg ' + ratingClass(m.motm.rating) + '">' + m.motm.rating.toFixed(1) + '</span>' +
            (m.motm.playerId ? '<button class="mini-btn" data-jump-player="' + esc(m.motm.playerId) + '">Player Heatmap &#8599;</button>' : '') +
          '</div>' +
        '</div>' +
        '<div style="margin:12px 0;">' +
          '<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">MATCH MOMENTUM (0\' – 90\')</div>' +
          buildMomentumSVG(m.momentum, h.code, a.code) +
        '</div>' +
        '<div>' +
          '<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">MATCH TIMELINE</div>' +
          '<div class="fm-timeline">' +
            m.events.map(function (ev) {
              var icon = ev.type === "goal"
                ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="var(--win)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-label="Goal"><circle cx="12" cy="12" r="9"/><polygon points="12 7 15.5 9.8 14.2 14 9.8 14 8.5 9.8 12 7"/></svg>'
                : (ev.type === "card"
                  ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="var(--draw)" stroke="var(--draw)" stroke-width="1.5" aria-label="Card"><rect x="6" y="3" width="12" height="18" rx="2"/></svg>'
                  : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="var(--text-muted)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-label="Event"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>');
              var sideCls = ev.team === "home" ? "ev-home" : "ev-away";
              return '<div class="fm-ev ' + sideCls + '">' +
                '<span class="fm-ev-min">' + esc(ev.min) + '</span>' +
                '<span class="fm-ev-icon">' + icon + '</span>' +
                '<div><strong>' + esc(ev.player) + '</strong><div style="font-size:11px;color:var(--text-muted);">' + esc(ev.detail) + '</div></div>' +
              '</div>';
            }).join("") +
          '</div>' +
        '</div>';
    } else if (fmState.pmTab === "stats") {
      var st = m.stats;
      var statRows = [
        ["Ball Possession", st.poss[0], st.poss[1], st.poss[0] + "%", st.poss[1] + "%"],
        ["Expected Goals (xG)", st.xg[0], st.xg[1], st.xg[0].toFixed(2), st.xg[1].toFixed(2)],
        ["Expected Goals on Target", st.xgot[0], st.xgot[1], st.xgot[0].toFixed(2), st.xgot[1].toFixed(2)],
        ["Total Shots", st.shots[0], st.shots[1], String(st.shots[0]), String(st.shots[1])],
        ["Shots on Target", st.sot[0], st.sot[1], String(st.sot[0]), String(st.sot[1])],
        ["Big Chances", st.bigChances[0], st.bigChances[1], String(st.bigChances[0]), String(st.bigChances[1])],
        ["Accurate Passes", st.passes[0], st.passes[1], st.passes[0] + " (" + st.passAcc[0] + "%)", st.passes[1] + " (" + st.passAcc[1] + "%)"],
        ["Corners", st.corners[0], st.corners[1], String(st.corners[0]), String(st.corners[1])],
        ["Tackles Won", st.tackles[0], st.tackles[1], String(st.tackles[0]), String(st.tackles[1])],
        ["Fouls Committed", st.fouls[0], st.fouls[1], String(st.fouls[0]), String(st.fouls[1])],
        ["Goalkeeper Saves", st.saves[0], st.saves[1], String(st.saves[0]), String(st.saves[1])]
      ];
      tabHtml = statRows.map(function (rw) {
        var tot = (rw[1] + rw[2]) || 1;
        var hw = (rw[1] / tot) * 100;
        return '<div class="comp-row">' +
          '<div class="comp-head"><strong>' + esc(rw[3]) + '</strong><span style="color:var(--text-muted);">' + esc(rw[0]) + '</span><strong>' + esc(rw[4]) + '</strong></div>' +
          '<div class="comp-track"><div class="comp-h" style="width:' + hw.toFixed(1) + '%"></div><div class="comp-a" style="width:' + (100 - hw).toFixed(1) + '%"></div></div>' +
        '</div>';
      }).join("");
    } else if (fmState.pmTab === "shotmap") {
      tabHtml =
        buildShotMapSVG(m) +
        '<div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:var(--text-muted);margin:8px 0 10px;">' +
          '<span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#facc15;margin-right:4px;"></span>Goal</span>' +
          '<span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--win);border:1px solid #fff;margin-right:4px;"></span>On Target / Saved</span>' +
          '<span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;border:1.5px dashed var(--accent);margin-right:4px;"></span>Off Target</span>' +
          '<span>Circle size = Shot xG</span>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Min</th><th>Club</th><th>Player</th><th>Outcome</th><th class="num">xG</th></tr></thead><tbody>' +
          (m.shots || []).map(function (s) {
            var code = s.team === "home" ? m.home : m.away;
            var outBadge = s.out === "goal" ? '<span class="tag tag-override">Goal</span>' : (s.out === "saved" ? '<span class="tag tag-ucl">Saved</span>' : '<span class="tag tag-prov">Off Target</span>');
            return '<tr><td>' + esc(s.min) + '</td><td><strong>' + esc(code) + '</strong></td><td>' + esc(s.player) + '</td><td>' + outBadge + '</td><td class="num"><strong>' + s.xg.toFixed(2) + '</strong></td></tr>';
          }).join("") +
        '</tbody></table></div>';
    } else if (fmState.pmTab === "lineups") {
      var lMode = (window.PitchIQV8 && window.PitchIQV8.getLineupMode) ? window.PitchIQV8.getLineupMode() : "formation";
      tabHtml =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
          '<div class="pill-row">' +
            '<button class="pill' + (lMode === "formation" ? ' active' : '') + '" data-lmode="formation">Formation Pitch</button>' +
            '<button class="pill' + (lMode === "network" ? ' active' : '') + '" data-lmode="network">Passing Network</button>' +
          '</div>' +
        '</div>' +
        (lMode === "network" && window.PitchIQV8 && window.PitchIQV8.buildPassingNetworkSVG
          ? window.PitchIQV8.buildPassingNetworkSVG(m)
          : buildFormationPitchHTML(m));
    } else if (fmState.pmTab === "heatmap") {
      var targetOptions =
        '<option value="home"' + (fmState.pmHeatTarget === "home" ? ' selected' : '') + '>' + esc(h.name) + ' — Team Shape Heatmap</option>' +
        '<option value="away"' + (fmState.pmHeatTarget === "away" ? ' selected' : '') + '>' + esc(a.name) + ' — Team Shape Heatmap</option>' +
        matchPlayers.map(function (pl) {
          return '<option value="pl:' + esc(pl.id) + '"' + (fmState.pmHeatTarget === ("pl:" + pl.id) ? ' selected' : '') + '>' + esc(pl.name) + ' (' + esc(pl.club) + ' &bull; ' + esc(pl.pos) + ')</option>';
        }).join("");

      tabHtml =
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">' +
          '<select id="pm-heat-select" class="select" style="flex:1;min-width:190px;">' + targetOptions + '</select>' +
          '<button id="pm-heat-dl" class="mini-btn">Download PNG</button>' +
        '</div>' +
        '<div class="fm-heat-controls">' +
          '<label><input type="checkbox" id="pm-heat-grid"' + (fmState.pmHeatGrid ? ' checked' : '') + '> 3&times;3 Tactical Zones</label>' +
          '<label><input type="checkbox" id="pm-heat-dots"' + (fmState.pmHeatTouches ? ' checked' : '') + '> Touch Dots</label>' +
        '</div>' +
        '<div class="fm-canvas-wrap"><canvas id="pm-heat-canvas" width="520" height="330"></canvas></div>' +
        '<div id="pm-heat-zones" class="fm-zone-strip"></div><div style="font-size:10.5px;color:var(--text-dim);margin-top:5px;">Team shape and player zones reflect tactical estimates scaled to match possession, shots, and formation.</div>';
    }

    box.innerHTML =
      '<div class="card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
          '<div>' + compTag(m.comp) + ' <span style="font-size:11.5px;color:var(--text-muted);">' + esc(window.PitchIQEngine && window.PitchIQEngine.formatRoundLabel ? window.PitchIQEngine.formatRoundLabel(m.comp, m.round) : ('Round ' + m.round)) + '</span></div>' +
          '<div style="display:flex;align-items:center;gap:6px;"><span style="font-size:11.5px;color:var(--text-muted);">' + esc(m.date) + ' &bull; ' + esc(m.venue) + '</span><button id="pm-share-btn" class="mini-btn">Share Card</button></div>' +
        '</div>' +
        '<div class="hero-match">' +
          '<div class="hero-club">' + shield(m.home, 46) + '<strong>' + esc(h.name) + '</strong><span>xG ' + m.stats.xg[0].toFixed(2) + '</span></div>' +
          '<div><div class="hero-xg">' + m.hs + ' - ' + m.as + '</div><div class="hero-sub">Full Time (HT ' + esc(m.ht) + ')</div></div>' +
          '<div class="hero-club">' + shield(m.away, 46) + '<strong>' + esc(a.name) + '</strong><span>xG ' + m.stats.xg[1].toFixed(2) + '</span></div>' +
        '</div>' +
        '<div class="sub-tabs">' +
          '<button class="sub-tab' + (fmState.pmTab === "overview" ? ' active' : '') + '" data-pmtab="overview">Overview &amp; Momentum</button>' +
          '<button class="sub-tab' + (fmState.pmTab === "stats" ? ' active' : '') + '" data-pmtab="stats">Match Stats</button>' +
          '<button class="sub-tab' + (fmState.pmTab === "shotmap" ? ' active' : '') + '" data-pmtab="shotmap">Shot Map</button>' +
          '<button class="sub-tab' + (fmState.pmTab === "lineups" ? ' active' : '') + '" data-pmtab="lineups">Lineups &amp; Ratings</button>' +
          '<button class="sub-tab' + (fmState.pmTab === "heatmap" ? ' active' : '') + '" data-pmtab="heatmap">Pitch Heatmap</button>' +
        '</div>' +
        tabHtml +
      '</div>';

    box.querySelectorAll("[data-pmtab]").forEach(function (t) {
      t.addEventListener("click", function () {
        fmState.pmTab = t.getAttribute("data-pmtab");
        renderPastInspector();
      });
    });
    box.querySelectorAll("[data-lmode]").forEach(function (lm) {
      lm.addEventListener("click", function () {
        if (window.PitchIQV8 && window.PitchIQV8.setLineupMode) {
          window.PitchIQV8.setLineupMode(lm.getAttribute("data-lmode"));
          renderPastInspector();
        }
      });
    });

    var pmSh = document.getElementById("pm-share-btn"); if (pmSh) pmSh.addEventListener("click", function () { if (window.PitchIQV7) window.PitchIQV7.sharePastMatchCard(m); });
    box.querySelectorAll("[data-jump-player]").forEach(function (el) {
      el.addEventListener("click", function () {
        openPlayer(el.getAttribute("data-jump-player"));
      });
    });

    if (fmState.pmTab === "heatmap") {
      drawPastMatchHeatmap(m);
      var hs = document.getElementById("pm-heat-select");
      if (hs) hs.addEventListener("change", function (e) { fmState.pmHeatTarget = e.target.value; drawPastMatchHeatmap(m); });
      var hg = document.getElementById("pm-heat-grid");
      if (hg) hg.addEventListener("change", function (e) { fmState.pmHeatGrid = e.target.checked; drawPastMatchHeatmap(m); });
      var hd = document.getElementById("pm-heat-dots");
      if (hd) hd.addEventListener("change", function (e) { fmState.pmHeatTouches = e.target.checked; drawPastMatchHeatmap(m); });
      var dl = document.getElementById("pm-heat-dl");
      if (dl) dl.addEventListener("click", function () {
        HeatmapEngine.downloadPNG(document.getElementById("pm-heat-canvas"), m.id + "-heatmap.png");
      });
    }
  }

  function drawPastMatchHeatmap(m) {
    var canvas = document.getElementById("pm-heat-canvas");
    var zEl = document.getElementById("pm-heat-zones");
    if (!canvas) return;
    var zones, seedKey, label, badge;
    if (fmState.pmHeatTarget === "home") {
      zones = m.teamZones.home;
      seedKey = m.id + "_home";
      label = ((DATA.clubs[m.home] && DATA.clubs[m.home].name) || m.home) + " Attack \u2192";
      badge = m.home;
    } else if (fmState.pmHeatTarget === "away") {
      zones = m.teamZones.away;
      seedKey = m.id + "_away";
      label = ((DATA.clubs[m.away] && DATA.clubs[m.away].name) || m.away) + " Attack \u2192";
      badge = m.away;
    } else {
      var pid = fmState.pmHeatTarget.replace("pl:", "");
      var pl = getPlayerById(pid);
      zones = pl ? pl.zones : m.teamZones.home;
      seedKey = m.id + "_" + pid;
      label = (pl ? pl.name : "Player") + " Attack \u2192";
      badge = pl ? String(pl.num) : "PL";
    }
    var pts = HeatmapEngine.generatePoints(zones, seedKey, "all", 210);
    var st = HeatmapEngine.render(canvas, pts, {
      showGrid: fmState.pmHeatGrid,
      showTouches: fmState.pmHeatTouches,
      showAverage: true,
      badgeLabel: badge,
      attackLabel: label
    });
    if (zEl && st) {
      zEl.innerHTML =
        '<div><span>Defensive Third</span><strong>' + st.defPct + '%</strong></div>' +
        '<div><span>Middle Third</span><strong>' + st.midPct + '%</strong></div>' +
        '<div><span>Attacking Third</span><strong>' + st.attPct + '%</strong></div>' +
        '<div><span>Left / Center / Right</span><strong>' + st.leftPct + '% / ' + st.centerPct + '% / ' + st.rightPct + '%</strong></div>';
    }
  }

  /* ===================== VIEW B: PLAYER STATS & HEATMAPS ===================== */
  function populatePlayerClubs() {
    var sel = document.getElementById("pl-club-filter");
    if (!sel || sel.options.length > 1) return;
    var seen = {};
    FM.players.forEach(function (p) { seen[p.club] = true; });
    Object.keys(seen).map(function (c) { return DATA.clubs[c]; }).filter(Boolean).sort(function (a, b) {
      return a.name.localeCompare(b.name);
    }).forEach(function (cl) {
      var o = document.createElement("option");
      o.value = cl.code;
      o.textContent = cl.name;
      sel.appendChild(o);
    });
  }

  function getFilteredPlayers() {
    var q = fmState.plSearch.trim().toLowerCase();
    var list = FM.players.filter(function (p) {
      var pCompOk = fmState.plComp === "ALL" || (p.comps || []).indexOf(fmState.plComp) >= 0;
      if (!pCompOk) return false;
      if (fmState.plPos !== "ALL" && p.pos !== fmState.plPos) return false;
      if (fmState.plClub !== "ALL" && p.club !== fmState.plClub) return false;
      if (fmState.plFavOnly && window.PitchIQV7 && !window.PitchIQV7.isPlayerFav(p.id) && !window.PitchIQV7.isClubFav(p.club)) return false;
      if (q) {
        var cn = (DATA.clubs[p.club] ? DATA.clubs[p.club].name : p.club).toLowerCase();
        if (p.name.toLowerCase().indexOf(q) < 0 && cn.indexOf(q) < 0 && p.role.toLowerCase().indexOf(q) < 0 && p.nat.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      var k = fmState.plSort;
      if (k === "ga") return (b.goals + b.assists) - (a.goals + a.assists);
      return (b[k] || 0) - (a[k] || 0);
    });
    return list;
  }

  function renderPlayersList() {
    var el = document.getElementById("pl-list");
    var countEl = document.getElementById("pl-count-kpi");
    if (!el) return;
    var items = getFilteredPlayers();
    if (countEl) countEl.textContent = String(items.length);

    if (!items.length) {
      el.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);padding:26px;">No players match your current filters.</div>';
      return;
    }

    el.innerHTML = '<div class="card table-wrap" style="padding:0;overflow:hidden;"><table class="data-table fm-player-table"><thead><tr>' +
      '<th>#</th><th>Player</th><th>Pos</th><th class="num">Apps</th><th class="num">G</th><th class="num">A</th><th class="num">xG</th><th class="num">Pass%</th><th class="num">Rating</th><th class="num">Cmp</th>' +
      '</tr></thead><tbody>' +
      items.map(function (p, idx) {
        var selCls = p.id === fmState.selectedPlayerId ? " fm-row-selected" : "";
        var club = DATA.clubs[p.club];
        return '<tr class="fm-pl-row' + selCls + '" data-pl-id="' + esc(p.id) + '">' +
          '<td style="color:var(--text-dim);font-weight:700;">' + (idx + 1) + '</td>' +
          '<td><div style="display:flex;align-items:center;gap:8px;">' + shield(p.club, 24) +
            '<div><div style="font-weight:700;font-size:13px;">' + esc(p.name) + '</div>' +
            '<div style="font-size:10.5px;color:var(--text-muted);">' + esc(club ? club.name : p.club) + ' &bull; ' + esc(p.role) + '</div></div></div></td>' +
          '<td><span class="tag fm-pos-' + esc(p.pos.toLowerCase()) + '">' + esc(p.pos) + '</span></td>' +
          '<td class="num">' + p.apps + '</td>' +
          '<td class="num"><strong>' + p.goals + '</strong></td>' +
          '<td class="num">' + p.assists + '</td>' +
          '<td class="num">' + p.xg.toFixed(1) + '</td>' +
          '<td class="num">' + p.passAcc.toFixed(1) + '%</td>' +
          '<td class="num"><span class="fm-rating ' + ratingClass(p.rating) + '">' + p.rating.toFixed(2) + '</span></td>' +
          '<td class="num"><button type="button" class="mini-btn" data-pl-qcmp="' + esc(p.id) + '" title="Compare player">+ Cmp</button></td>' +
        '</tr>';
      }).join("") +
    '</tbody></table></div>';

    el.querySelectorAll("[data-pl-qcmp]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var pid = btn.getAttribute("data-pl-qcmp");
        if (window.PitchIQV15 && window.PitchIQV15.queuePlayerCompare) window.PitchIQV15.queuePlayerCompare(pid);
        if (window.PitchIQV8 && window.PitchIQV8.toast) window.PitchIQV8.toast("Queued for Player Compare", "ok");
        if (window.PitchIQV9 && window.PitchIQV9.setPlayerMode) window.PitchIQV9.setPlayerMode("compare");
      });
    });

    el.querySelectorAll("[data-pl-id]").forEach(function (row) {
      row.addEventListener("click", function () {
        fmState.selectedPlayerId = row.getAttribute("data-pl-id");
        renderPlayersList();
        renderPlayerInspector();
      });
    });
  }

  function buildPlayerRadarSVG(p, cmp) {
    var labels = p.pos === "GK"
      ? ["Shot Stop", "Distribution", "Sweeping", "Command", "Reflexes", "Impact"]
      : ["Shooting", "Creativity", "Passing", "Dribbling", "Defense", "Impact"];
    var cx = 150, cy = 136, R = 90, n = labels.length;
    var svg = '<svg viewBox="0 0 300 272" style="width:100%;max-width:320px;display:block;margin:0 auto;">';
    [0.25, 0.5, 0.75, 1.0].forEach(function (lvl) {
      var pts = [];
      for (var i = 0; i < n; i++) {
        var ang = -Math.PI / 2 + (i * 2 * Math.PI / n);
        pts.push((cx + R * lvl * Math.cos(ang)).toFixed(1) + "," + (cy + R * lvl * Math.sin(ang)).toFixed(1));
      }
      svg += '<polygon points="' + pts.join(" ") + '" fill="none" stroke="var(--border)" stroke-width="1"/>';
    });
    for (var i = 0; i < n; i++) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI / n);
      svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + R * Math.cos(ang)).toFixed(1) + '" y2="' + (cy + R * Math.sin(ang)).toFixed(1) + '" stroke="var(--border)" stroke-width="1"/>';
      svg += '<text x="' + (cx + (R + 22) * Math.cos(ang)).toFixed(1) + '" y="' + (cy + (R + 17) * Math.sin(ang)).toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="var(--text-muted)" font-weight="600">' + esc(labels[i]) + '</text>';
    }
    function poly(vals, col) {
      var pts = vals.map(function (v, idx) {
        var rr = (Math.max(15, Math.min(100, v)) / 100) * R;
        var ang = -Math.PI / 2 + (idx * 2 * Math.PI / n);
        return (cx + rr * Math.cos(ang)).toFixed(1) + "," + (cy + rr * Math.sin(ang)).toFixed(1);
      });
      return '<polygon points="' + pts.join(" ") + '" fill="' + col + '" fill-opacity="0.22" stroke="' + col + '" stroke-width="2.2"/>';
    }
    svg += poly(p.radar, "var(--win)");
    if (cmp) svg += poly(cmp.radar, "var(--accent)");
    svg += '</svg>';
    return svg;
  }

  function renderPlayerInspector() {
    var box = document.getElementById("pl-inspector");
    if (!box) return;
    var p = getPlayerById(fmState.selectedPlayerId);
    if (!p) return;
    var club = DATA.clubs[p.club];
    var cmp = fmState.comparePlayerId && fmState.comparePlayerId !== p.id ? getPlayerById(fmState.comparePlayerId) : null;

    var cmpOptions = '<option value="">Compare with another player...</option>' +
      FM.players.filter(function (x) { return x.id !== p.id; }).map(function (x) {
        return '<option value="' + esc(x.id) + '"' + (fmState.comparePlayerId === x.id ? ' selected' : '') + '>' + esc(x.name) + ' (' + esc(x.club) + ' &bull; ' + esc(x.pos) + ')</option>';
      }).join("");

    // Recent appearances from Past Matches
    var recent = [];
    FM.pastMatches.forEach(function (m) {
      var allXI = (m.lineups.homeXI || []).concat(m.lineups.awayXI || []);
      for (var i = 0; i < allXI.length; i++) {
        if (allXI[i].pid === p.id) {
          recent.push({ match: m, rating: allXI[i].r });
          break;
        }
      }
    });

    var gkBlock = p.gkStats ? (
      '<div class="stat-grid" style="margin-bottom:10px;">' +
        '<div class="stat-box"><span>Saves</span><strong>' + p.gkStats.saves + '</strong></div>' +
        '<div class="stat-box"><span>Save %</span><strong style="color:var(--win);">' + p.gkStats.savePct.toFixed(1) + '%</strong></div>' +
        '<div class="stat-box"><span>Clean Sheets</span><strong>' + p.gkStats.cleanSheets + '</strong></div>' +
        '<div class="stat-box"><span>Goals Prevented</span><strong style="color:var(--accent);">+' + p.gkStats.goalsPrevented.toFixed(1) + '</strong></div>' +
      '</div>'
    ) : "";

    var cmpBarsHtml = "";
    if (cmp) {
      var cRows = [
        ["FotMob Rating", p.rating, cmp.rating, p.rating.toFixed(2), cmp.rating.toFixed(2)],
        ["Goals", p.goals, cmp.goals, String(p.goals), String(cmp.goals)],
        ["Assists", p.assists, cmp.assists, String(p.assists), String(cmp.assists)],
        ["Expected Goals (xG)", p.xg, cmp.xg, p.xg.toFixed(1), cmp.xg.toFixed(1)],
        ["Key Passes / 90", p.keyPasses90, cmp.keyPasses90, p.keyPasses90.toFixed(1), cmp.keyPasses90.toFixed(1)],
        ["Dribbles / 90", p.dribbles90, cmp.dribbles90, p.dribbles90.toFixed(1), cmp.dribbles90.toFixed(1)],
        ["Pass Accuracy %", p.passAcc, cmp.passAcc, p.passAcc.toFixed(1) + "%", cmp.passAcc.toFixed(1) + "%"]
      ];
      cmpBarsHtml =
        '<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">' +
          '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:8px;">' +
            '<span style="color:var(--win);font-weight:700;">&#9679; ' + esc(p.name) + '</span>' +
            '<span style="color:var(--accent);font-weight:700;">&#9679; ' + esc(cmp.name) + '</span>' +
          '</div>' +
          cRows.map(function (rw) {
            var tot = (rw[1] + rw[2]) || 1;
            var pw = (rw[1] / tot) * 100;
            return '<div class="comp-row">' +
              '<div class="comp-head"><strong>' + esc(rw[3]) + '</strong><span style="color:var(--text-muted);">' + esc(rw[0]) + '</span><strong>' + esc(rw[4]) + '</strong></div>' +
              '<div class="comp-track"><div class="comp-h" style="width:' + pw.toFixed(1) + '%"></div><div class="comp-a" style="width:' + (100 - pw).toFixed(1) + '%"></div></div>' +
            '</div>';
          }).join("") +
        '</div>';
    }

    box.innerHTML =
      '<div class="card">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--border);">' +
          '<div style="display:flex;align-items:center;gap:12px;">' +
            shield(p.club, 48) +
            '<div>' +
              '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
                '<strong style="font-size:18px;">' + esc(p.name) + '</strong>' +
                '<span class="tag fm-pos-' + esc(p.pos.toLowerCase()) + '">#' + p.num + ' ' + esc(posLabel(p.pos)) + '</span>' +
              '</div>' +
              '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">' + esc(club ? club.name : p.club) + ' &bull; ' + esc(p.role) + ' &bull; ' + esc(p.nat) + ', Age ' + p.age + '</div>' +
              '<div style="font-size:11px;color:var(--text-dim);margin-top:3px;">' + esc(p.compBreakdown) + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="text-align:right;">' +
            '<div style="font-size:10px;text-transform:uppercase;color:var(--text-muted);font-weight:700;">Season Rating</div>' +
            '<span class="fm-rating fm-rating-lg ' + ratingClass(p.rating) + '" style="margin-top:3px;">' + p.rating.toFixed(2) + '</span><div style="display:flex;gap:5px;justify-content:flex-end;margin-top:6px;"><button id="pl-star-btn" class="star-btn' + (window.PitchIQV7 && window.PitchIQV7.isPlayerFav(p.id) ? ' active' : '') + '" aria-label="Favorite player"><svg viewBox="0 0 24 24" width="13" height="13" fill="' + (window.PitchIQV7 && window.PitchIQV7.isPlayerFav(p.id) ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="display:block;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></button><button id="pl-share-btn" class="mini-btn">Share</button></div>' +
          '</div>' +
        '</div>' +

        // THERMAL PITCH HEATMAP STUDIO
        '<div style="margin-top:12px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
            '<strong style="font-size:13px;">Interactive Thermal Pitch Heatmap</strong>' +
            '<button id="pl-heat-dl" class="mini-btn">Download PNG</button>' +
          '</div>' +
          '<div class="pill-row" style="margin-bottom:8px;">' +
            '<button class="pill' + (fmState.plHeatLayer === "all" ? ' active' : '') + '" data-hlayer="all">All Touches</button>' +
            '<button class="pill' + (fmState.plHeatLayer === "attack" ? ' active' : '') + '" data-hlayer="attack">Attacking &amp; Box</button>' +
            '<button class="pill' + (fmState.plHeatLayer === "prog" ? ' active' : '') + '" data-hlayer="prog">Ball Progression</button>' +
            '<button class="pill' + (fmState.plHeatLayer === "def" ? ' active' : '') + '" data-hlayer="def">Defensive Press</button>' +
          '</div>' +
          '<div class="fm-heat-controls">' +
            '<label><input type="checkbox" id="pl-heat-grid"' + (fmState.plHeatGrid ? ' checked' : '') + '> 3&times;3 Tactical Zones</label>' +
            '<label><input type="checkbox" id="pl-heat-dots"' + (fmState.plHeatTouches ? ' checked' : '') + '> Touch Dots</label>' +
            '<label><input type="checkbox" id="pl-heat-avg"' + (fmState.plHeatAvg ? ' checked' : '') + '> Average Position (#' + p.num + ')</label>' +
          '</div>' +
          '<div class="fm-canvas-wrap"><canvas id="pl-heat-canvas" width="520" height="330"></canvas></div>' +
          '<div id="pl-heat-zones" class="fm-zone-strip"></div><div style="font-size:10.5px;color:var(--text-dim);margin-top:5px;">Heatmap zones show position-and-event-calibrated tactical density estimates (not proprietary Optical Tracking GPS coordinates).</div>' +
        '</div>' +

        // SEASON STATS GRID
        '<div style="margin-top:14px;">' +
          '<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">2026–27 SEASON METRICS (' + p.apps + ' APPS &bull; ' + p.mins + ' MINS)</div>' +
          gkBlock +
          '<div class="stat-grid">' +
            '<div class="stat-box"><span>Goals (Non-Penalty)</span><strong>' + p.goals + ' (' + p.npg + ')</strong></div>' +
            '<div class="stat-box"><span>Assists</span><strong>' + p.assists + '</strong></div>' +
            '<div class="stat-box"><span>Expected Goals (xG)</span><strong>' + p.xg.toFixed(1) + '</strong></div>' +
            '<div class="stat-box"><span>Expected Assists (xA)</span><strong>' + p.xa.toFixed(1) + '</strong></div>' +
            '<div class="stat-box"><span>Shots / On Target (per 90)</span><strong>' + p.shots90.toFixed(1) + ' / ' + p.sot90.toFixed(1) + '</strong></div>' +
            '<div class="stat-box"><span>Key Passes / 90</span><strong>' + p.keyPasses90.toFixed(1) + '</strong></div>' +
            '<div class="stat-box"><span>Pass Accuracy</span><strong>' + p.passAcc.toFixed(1) + '%</strong></div>' +
            '<div class="stat-box"><span>Successful Dribbles / 90</span><strong>' + p.dribbles90.toFixed(1) + '</strong></div>' +
            '<div class="stat-box"><span>Defensive Actions / 90</span><strong>' + p.defActions90.toFixed(1) + '</strong></div>' +
            '<div class="stat-box"><span>Recorded Top Speed</span><strong>' + p.topSpeed.toFixed(1) + ' km/h</strong></div>' +
          '</div>' +
        '</div>' +

        // RADAR + COMPARISON
        '<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
            '<strong style="font-size:13px;">Player Percentile Radar &amp; Head-to-Head Compare</strong>' +
            '<select id="pl-cmp-select" class="select" style="max-width:240px;">' + cmpOptions + '</select>' +
          '</div>' +
          buildPlayerRadarSVG(p, cmp) +
          cmpBarsHtml +
        '</div>' +

        // RECENT MATCH LOGS
        (recent.length ? (
          '<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">' +
            '<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">RECENT ANALYZED MATCHES</div>' +
            recent.map(function (r) {
              var m = r.match;
              return '<div class="slip-item" style="cursor:pointer;" data-jump-match="' + esc(m.id) + '">' +
                '<div>' +
                  '<div style="font-size:10.5px;color:var(--text-muted);">' + esc(m.comp) + ' R' + m.round + ' &bull; ' + esc(m.date) + '</div>' +
                  '<div style="font-weight:700;font-size:12.5px;">' + esc((DATA.clubs[m.home] && DATA.clubs[m.home].name) || m.home) + ' ' + m.hs + ' - ' + m.as + ' ' + esc((DATA.clubs[m.away] && DATA.clubs[m.away].name) || m.away) + '</div>' +
                '</div>' +
                '<span class="fm-rating ' + ratingClass(r.rating) + '">' + r.rating.toFixed(1) + '</span>' +
              '</div>';
            }).join("") +
          '</div>'
        ) : '') +
      '</div>';

    // Render Canvas Heatmap
    drawPlayerHeatmap(p);

    box.querySelectorAll("[data-hlayer]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        fmState.plHeatLayer = btn.getAttribute("data-hlayer");
        box.querySelectorAll("[data-hlayer]").forEach(function (x) { x.classList.toggle("active", x === btn); });
        drawPlayerHeatmap(p);
      });
    });

    var pg = document.getElementById("pl-heat-grid");
    if (pg) pg.addEventListener("change", function (e) { fmState.plHeatGrid = e.target.checked; drawPlayerHeatmap(p); });
    var pd = document.getElementById("pl-heat-dots");
    if (pd) pd.addEventListener("change", function (e) { fmState.plHeatTouches = e.target.checked; drawPlayerHeatmap(p); });
    var pa = document.getElementById("pl-heat-avg");
    if (pa) pa.addEventListener("change", function (e) { fmState.plHeatAvg = e.target.checked; drawPlayerHeatmap(p); });
    var dl = document.getElementById("pl-heat-dl");
    if (dl) dl.addEventListener("click", function () {
      HeatmapEngine.downloadPNG(document.getElementById("pl-heat-canvas"), p.id + "-heatmap.png");
    });

    var psb = document.getElementById("pl-star-btn"); if (psb) psb.addEventListener("click", function () { if (window.PitchIQV7) { window.PitchIQV7.toggleFavPlayer(p.id); renderPlayersList(); renderPlayerInspector(); } });
    var psh = document.getElementById("pl-share-btn"); if (psh) psh.addEventListener("click", function () { if (window.PitchIQV7) window.PitchIQV7.sharePlayerCard(p); });
    var cmpSel = document.getElementById("pl-cmp-select");
    if (cmpSel) cmpSel.addEventListener("change", function (e) {
      fmState.comparePlayerId = e.target.value;
      renderPlayerInspector();
    });

    box.querySelectorAll("[data-jump-match]").forEach(function (el) {
      el.addEventListener("click", function () {
        openMatch(el.getAttribute("data-jump-match"));
      });
    });
  }

  function drawPlayerHeatmap(p) {
    var canvas = document.getElementById("pl-heat-canvas");
    var zEl = document.getElementById("pl-heat-zones");
    if (!canvas) return;
    var pts = HeatmapEngine.generatePoints(p.zones, "player_" + p.id, fmState.plHeatLayer, 200);
    var st = HeatmapEngine.render(canvas, pts, {
      showGrid: fmState.plHeatGrid,
      showTouches: fmState.plHeatTouches,
      showAverage: fmState.plHeatAvg,
      badgeLabel: "#" + p.num,
      attackLabel: p.name + " Direction of Attack \u2192"
    });
    if (zEl && st) {
      zEl.innerHTML =
        '<div><span>Defensive Third</span><strong>' + st.defPct + '%</strong></div>' +
        '<div><span>Middle Third</span><strong>' + st.midPct + '%</strong></div>' +
        '<div><span>Attacking Third</span><strong>' + st.attPct + '%</strong></div>' +
        '<div><span>Left / Center / Right</span><strong>' + st.leftPct + '% / ' + st.centerPct + '% / ' + st.rightPct + '%</strong></div>';
    }
  }

  /* ===================== PUBLIC API & BINDINGS ===================== */
  function openMatch(matchId) {
    fmState.selectedMatchId = matchId;
    fmState.pmTab = "overview";
    if (window.PitchIQShared && window.PitchIQShared.setView) {
      window.PitchIQShared.setView("past");
    }
  }

  function openPlayer(playerId) {
    fmState.selectedPlayerId = playerId;
    if (window.PitchIQShared && window.PitchIQShared.setView) {
      window.PitchIQShared.setView("players");
    }
  }

  function renderPastView() {
    populatePastClubs();
    renderPastList();
    renderPastInspector();
  }

  function renderPlayersView() {
    populatePlayerClubs();
    renderPlayersList();
    renderPlayerInspector();
  }

  function bindEvents() {
    // Past Matches filters
    document.querySelectorAll("[data-pm-comp]").forEach(function (b) {
      b.addEventListener("click", function () {
        fmState.pmComp = b.getAttribute("data-pm-comp"); fmState.pmPage = 1;
        document.querySelectorAll("[data-pm-comp]").forEach(function (x) { x.classList.toggle("active", x === b); });
        renderPastList();
      });
    });
    var pmSearch = document.getElementById("pm-search");
    if (pmSearch) pmSearch.addEventListener("input", function (e) { fmState.pmSearch = e.target.value; fmState.pmPage = 1; renderPastList(); });
    var pmClub = document.getElementById("pm-club-filter");
    if (pmClub) pmClub.addEventListener("change", function (e) { fmState.pmClub = e.target.value; fmState.pmPage = 1; renderPastList(); });
    var pmSort = document.getElementById("pm-sort");
    if (pmSort) pmSort.addEventListener("change", function (e) { fmState.pmSort = e.target.value; fmState.pmPage = 1; renderPastList(); });

    // Players filters
    document.querySelectorAll("[data-pl-comp]").forEach(function (b) {
      b.addEventListener("click", function () {
        fmState.plComp = b.getAttribute("data-pl-comp");
        document.querySelectorAll("[data-pl-comp]").forEach(function (x) { x.classList.toggle("active", x === b); });
        renderPlayersList();
      });
    });
    document.querySelectorAll("[data-pl-pos]").forEach(function (b) {
      b.addEventListener("click", function () {
        fmState.plPos = b.getAttribute("data-pl-pos");
        document.querySelectorAll("[data-pl-pos]").forEach(function (x) { x.classList.toggle("active", x === b); });
        renderPlayersList();
      });
    });
    var plSearch = document.getElementById("pl-search");
    if (plSearch) plSearch.addEventListener("input", function (e) { fmState.plSearch = e.target.value; renderPlayersList(); });
    var plClub = document.getElementById("pl-club-filter");
    if (plClub) plClub.addEventListener("change", function (e) { fmState.plClub = e.target.value; renderPlayersList(); });
    var plSort = document.getElementById("pl-sort");
    if (plSort) plSort.addEventListener("change", function (e) { fmState.plSort = e.target.value; renderPlayersList(); });
    var pmFav = document.getElementById("pm-fav-btn");
    if (pmFav) pmFav.addEventListener("click", function () {
      fmState.pmFavOnly = !fmState.pmFavOnly; fmState.pmPage = 1;
      pmFav.classList.toggle("active", fmState.pmFavOnly); renderPastList();
    });
    var plFav = document.getElementById("pl-fav-btn");
    if (plFav) plFav.addEventListener("click", function () {
      fmState.plFavOnly = !fmState.plFavOnly;
      plFav.classList.toggle("active", fmState.plFavOnly); renderPlayersList();
    });
  }

  document.addEventListener("DOMContentLoaded", bindEvents);

  window.PitchIQFotMob = {
    renderPastView: renderPastView,
    renderPlayersView: renderPlayersView,
    openMatch: openMatch,
    openPlayer: openPlayer,
    getPlayers: function () { return FM.players; },
    getPastMatches: function () { return FM.pastMatches; }
  };
})();
