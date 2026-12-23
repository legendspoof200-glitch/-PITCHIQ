/* PitchIQ Version 8 Pro Feature Suite & Clean Workspace Controller
 * Adds: Multi-Match Comparator, Fixture Congestion & Fatigue Index, Race & Magic Number Tracker,
 * Goal-Timing Windows & Late-Drama Profile, Passing Network & Tactical Chemistry SVG,
 * Smart Alerts Bell & Matchday Digest, 66-Club Power Rankings, Settings Popover (5 themes + accents + density),
 * Toast Notifications & Keyboard Shortcuts (? cheat sheet, 1-7 views, J/K fixture nav).
 */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var ENG = window.PitchIQEngine;
  var UI_KEY = "pitchiq_ui_v8";
  var ALERTS_KEY = "pitchiq_alerts_seen_v8";

  function loadJSON(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || "null") || fb; } catch (e) { return fb; }
  }
  function saveJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  var uiPrefs = Object.assign({
    accent: "emerald",    // emerald | amber | blue | violet
    density: "cozy",      // cozy | compact
    theme: "obsidian"
  }, loadJSON(UI_KEY, {}));

  var compareIds = [];
  var raceGroup = "top"; // "top" | "bottom"
  var prState = { comp: "ALL", chip: "ALL", search: "", sort: "power" };
  var lineupMode = "formation"; // "formation" | "network"
  var clubSubTab = "profile";   // "profile" | "rankings"
  var seenAlertsCount = 0;
  try { seenAlertsCount = Number(localStorage.getItem(ALERTS_KEY) || 0) || 0; } catch (e) { seenAlertsCount = 0; }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function pct(x, dp) {
    return (x * 100).toFixed(dp === undefined ? 1 : dp) + "%";
  }
  function shield(code, sz) {
    if (window.PitchIQShared && window.PitchIQShared.shieldSVG) return window.PitchIQShared.shieldSVG(code, sz);
    var c = (DATA.clubs && DATA.clubs[code]) || { color: "#334155", color2: "#fff" };
    return '<svg width="' + (sz || 24) + '" height="' + (sz || 24) + '" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" fill="' + c.color + '"/><text x="18" y="22" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">' + esc(code) + '</text></svg>';
  }
  function clubName(code) {
    return (DATA.clubs && DATA.clubs[code]) ? DATA.clubs[code].name : code;
  }
  function getFixture(id) {
    for (var i = 0; i < DATA.fixtures.length; i++) {
      if (DATA.fixtures[i].id === id) return DATA.fixtures[i];
    }
    return null;
  }

  /* ===================== TOAST NOTIFICATION SYSTEM ===================== */
  function toast(msg, type) {
    var host = document.getElementById("pq-toast-host");
    if (!host) {
      host = document.createElement("div");
      host.id = "pq-toast-host";
      host.className = "pq-toast-host";
      document.body.appendChild(host);
    }
    var el = document.createElement("div");
    el.className = "pq-toast pq-toast-" + (type || "info");
    el.innerHTML = '<span class="pq-toast-dot"></span><span>' + esc(msg) + '</span>';
    host.appendChild(el);
    requestAnimationFrame(function () { el.classList.add("show"); });
    setTimeout(function () {
      el.classList.remove("show");
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, 2600);
  }

  /* ===================== UI PERSONALIZER (ACCENT, DENSITY, THEMES) ===================== */
  function applyUIPrefs() {
    document.documentElement.setAttribute("data-accent", uiPrefs.accent || "emerald");
    document.documentElement.setAttribute("data-density", uiPrefs.density || "cozy");
    var accSel = document.getElementById("pref-accent-sel");
    if (accSel) accSel.value = uiPrefs.accent || "emerald";
    var denSel = document.getElementById("pref-density-sel");
    if (denSel) denSel.value = uiPrefs.density || "cozy";
  }

  function setAccent(val) {
    uiPrefs.accent = val;
    saveJSON(UI_KEY, uiPrefs);
    applyUIPrefs();
    toast("Accent switched to " + val.charAt(0).toUpperCase() + val.slice(1), "ok");
  }

  function setDensity(val) {
    uiPrefs.density = val;
    saveJSON(UI_KEY, uiPrefs);
    applyUIPrefs();
    toast("Layout density: " + (val === "compact" ? "Compact" : "Comfortable"), "info");
  }

  function togglePopover(id) {
    var ids = ["settings-popover", "alerts-popover"];
    ids.forEach(function (other) {
      var el = document.getElementById(other);
      if (!el) return;
      if (other === id) el.classList.toggle("open");
      else el.classList.remove("open");
    });
  }

  function closePopovers() {
    ["settings-popover", "alerts-popover"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.classList.remove("open");
    });
  }

  /* ===================== FEATURE 1: MULTI-MATCH COMPARATOR DESK ===================== */
  function isInCompare(id) { return compareIds.indexOf(id) >= 0; }

  function toggleCompare(fxId) {
    var idx = compareIds.indexOf(fxId);
    if (idx >= 0) {
      compareIds.splice(idx, 1);
      toast("Removed fixture from Compare Desk", "info");
    } else {
      if (compareIds.length >= 3) {
        toast("Compare Desk holds up to 3 fixtures — remove one first", "warn");
        return false;
      }
      compareIds.push(fxId);
      toast("Added to Compare Desk (" + compareIds.length + "/3)", "ok");
    }
    renderCompareDock();
    return isInCompare(fxId);
  }

  function renderCompareDock() {
    var dock = document.getElementById("compare-dock");
    if (!dock) return;
    if (!compareIds.length) {
      dock.classList.remove("open");
      dock.innerHTML = "";
      return;
    }
    dock.classList.add("open");
    dock.innerHTML =
      '<div class="compare-dock-inner">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<strong>Compare Desk (' + compareIds.length + '/3)</strong>' +
          compareIds.map(function (id) {
            var fx = getFixture(id);
            if (!fx) return "";
            return '<span class="cmp-chip">' + esc(fx.home) + ' vs ' + esc(fx.away) +
              ' <button data-cmp-rm="' + esc(id) + '" aria-label="Remove">&times;</button></span>';
          }).join("") +
        '</div>' +
        '<div style="display:flex;gap:8px;">' +
          '<button id="cmp-clear-btn" class="mini-btn">Clear</button>' +
          '<button id="cmp-open-btn" class="btn-primary" style="padding:6px 12px;font-size:12px;">Open Comparison</button>' +
        '</div>' +
      '</div>';

    dock.querySelectorAll("[data-cmp-rm]").forEach(function (b) {
      b.addEventListener("click", function () { toggleCompare(b.getAttribute("data-cmp-rm")); });
    });
    var cb = document.getElementById("cmp-clear-btn");
    if (cb) cb.addEventListener("click", function () { compareIds = []; renderCompareDock(); });
    var ob = document.getElementById("cmp-open-btn");
    if (ob) ob.addEventListener("click", openCompareModal);
  }

  function openCompareModal() {
    var modal = document.getElementById("compare-modal");
    var body = document.getElementById("compare-modal-body");
    if (!modal || !body) return;
    if (!compareIds.length) {
      toast("Pick up to 3 fixtures with the Compare button first", "warn");
      return;
    }

    var cards = compareIds.map(function (id) {
      var fx = getFixture(id);
      if (!fx) return "";
      var h = DATA.clubs[fx.home], a = DATA.clubs[fx.away];
      var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg });
      var fatH = computeClubFatigue(fx.home, fx.date);
      var fatA = computeClubFatigue(fx.away, fx.date);
      var bestSide = pred.pHome >= pred.pAway && pred.pHome >= pred.pDraw ? "home" : (pred.pAway >= pred.pHome && pred.pAway >= pred.pDraw ? "away" : "draw");
      var bestLbl = bestSide === "home" ? h.name + " Win" : (bestSide === "away" ? a.name + " Win" : "Draw");
      var bestProb = bestSide === "home" ? pred.pHome : (bestSide === "away" ? pred.pAway : pred.pDraw);

      return '<div class="cmp-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--text-muted);margin-bottom:8px;">' +
          '<span>' + esc(fx.comp) + ' &bull; ' + esc(ENG.formatRoundLabel(fx.comp, fx.round)) + '</span>' +
          '<span>' + esc(fx.date) + '</span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:10px;">' +
          '<div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1;">' + shield(fx.home, 34) + '<strong style="font-size:12.5px;text-align:center;">' + esc(h.short) + '</strong></div>' +
          '<div style="text-align:center;"><div style="font-weight:800;font-size:16px;">' + esc(pred.topScore.label) + '</div><div style="font-size:10px;color:var(--text-dim);">xG ' + pred.lh.toFixed(2) + '-' + pred.la.toFixed(2) + '</div></div>' +
          '<div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1;">' + shield(fx.away, 34) + '<strong style="font-size:12.5px;text-align:center;">' + esc(a.short) + '</strong></div>' +
        '</div>' +
        '<div class="prob-bar" style="margin-bottom:6px;">' +
          '<div class="pb-h" style="width:' + (pred.pHome * 100).toFixed(1) + '%"></div>' +
          '<div class="pb-d" style="width:' + (pred.pDraw * 100).toFixed(1) + '%"></div>' +
          '<div class="pb-a" style="width:' + (pred.pAway * 100).toFixed(1) + '%"></div>' +
        '</div>' +
        '<div class="prob-labels" style="margin-bottom:10px;">' +
          '<span>H ' + pct(pred.pHome, 0) + '</span><span>D ' + pct(pred.pDraw, 0) + '</span><span>A ' + pct(pred.pAway, 0) + '</span>' +
        '</div>' +
        '<div class="cmp-stat-list">' +
          '<div><span>Over 2.5 Goals</span><strong>' + pct(pred.overs.o25, 1) + '</strong></div>' +
          '<div><span>Both Teams Score</span><strong>' + pct(pred.btts, 1) + '</strong></div>' +
          '<div><span>Elo Gap</span><strong>' + ((h.elo - a.elo) >= 0 ? "+" : "") + (h.elo - a.elo) + '</strong></div>' +
          '<div><span>Model Consensus</span><strong>' + esc(pred.ensemble ? pred.ensemble.consensusLabel : "Ensemble v3") + '</strong></div>' +
          '<div><span>Home Fatigue Risk</span><strong class="fat-' + fatH.level.toLowerCase() + '">' + fatH.score + '/100 (' + fatH.level + ')</strong></div>' +
          '<div><span>Away Fatigue Risk</span><strong class="fat-' + fatA.level.toLowerCase() + '">' + fatA.score + '/100 (' + fatA.level + ')</strong></div>' +
        '</div>' +
        '<button class="btn-win" style="width:100%;margin-top:10px;" data-cmp-slip="' + esc(fx.id) + '" data-cmp-mk="' + bestSide + '" data-cmp-lbl="' + esc(bestLbl) + '" data-cmp-pr="' + bestProb + '">Add Best Pick: ' + esc(bestLbl) + ' (' + pct(bestProb, 0) + ')</button>' +
      '</div>';
    }).join("");

    body.innerHTML = '<div class="cmp-grid cols-' + compareIds.length + '">' + cards + '</div>';
    modal.classList.add("open");

    body.querySelectorAll("[data-cmp-slip]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (window.PitchIQShared && window.PitchIQShared.addSlipPick) {
          window.PitchIQShared.addSlipPick(
            b.getAttribute("data-cmp-slip"),
            b.getAttribute("data-cmp-mk"),
            b.getAttribute("data-cmp-lbl"),
            Number(b.getAttribute("data-cmp-pr"))
          );
          toast("Added to Accumulator Slip", "ok");
        }
      });
    });
  }

  /* ===================== FEATURE 2: FIXTURE CONGESTION & FATIGUE INDEX ===================== */
  var _fatigueCache = {};
  function computeClubFatigue(code, refDateStr) {
    var key = code + "_" + (refDateStr || DATA.asOf);
    if (_fatigueCache[key]) return _fatigueCache[key];

    function parseLocalMs(ds) {
      if (!ds || typeof ds !== "string") return NaN;
      var p = ds.split("-").map(Number);
      if (p.length === 3 && p[0] && p[1] && p[2]) return new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0).getTime();
      return Date.parse(ds);
    }
    var refMs = parseLocalMs(refDateStr || DATA.asOf || "2026-12-22");
    if (isNaN(refMs)) refMs = Date.now();
    var clubFxs = DATA.fixtures.filter(function (f) { return f.home === code || f.away === code; });
    var upcoming = clubFxs.map(function (f) {
      return { fx: f, ms: parseLocalMs(f.date) };
    }).filter(function (x) { return !isNaN(x.ms) && x.ms >= refMs - 86400000; });
    upcoming.sort(function (u, v) { return u.ms - v.ms; });

    var g7 = 0, g14 = 0, g30 = 0, away30 = 0;
    var minGapDays = 99;
    for (var i = 0; i < upcoming.length; i++) {
      var diff = (upcoming[i].ms - refMs) / 86400000;
      if (diff <= 7) g7++;
      if (diff <= 14) g14++;
      if (diff <= 30) {
        g30++;
        if (upcoming[i].fx.away === code) away30++;
      }
      if (i > 0) {
        var gap = (upcoming[i].ms - upcoming[i - 1].ms) / 86400000;
        if (gap >= 1 && gap < minGapDays) minGapDays = gap;
      }
    }
    if (minGapDays === 99) minGapDays = 7;

    var score = Math.round(Math.max(8, Math.min(98,
      g7 * 16 + g14 * 7 + g30 * 4.5 + away30 * 3 + (minGapDays <= 3 ? 18 : (minGapDays <= 4 ? 10 : 0))
    )));
    var level = score >= 74 ? "Red" : (score >= 54 ? "High" : (score >= 34 ? "Moderate" : "Fresh"));
    var res = { code: code, g7: g7, g14: g14, g30: g30, away30: away30, minGap: Math.round(minGapDays), score: score, level: level, upcoming: upcoming.slice(0, 6) };
    _fatigueCache[key] = res;
    return res;
  }

  function renderClubFatigueCard(code) {
    var wrap = document.getElementById("club-fatigue-wrap");
    if (!wrap) return;
    var f = computeClubFatigue(code, DATA.asOf);
    var tone = f.level === "Red" ? "var(--loss)" : (f.level === "High" ? "var(--draw)" : (f.level === "Moderate" ? "var(--accent)" : "var(--win)"));
    wrap.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">' +
        '<div>' +
          '<div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;font-weight:700;">30-Day Fatigue Risk Score</div>' +
          '<div style="display:flex;align-items:baseline;gap:8px;"><strong style="font-size:28px;color:' + tone + ';">' + f.score + '/100</strong><span class="tag" style="background:rgba(255,255,255,0.06);color:' + tone + ';border:1px solid ' + tone + ';">' + f.level + ' Load</span></div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(4,minmax(72px,1fr));gap:8px;flex:1;max-width:440px;">' +
          '<div class="mini-kpi"><span>Next 7d</span><strong>' + f.g7 + '</strong></div>' +
          '<div class="mini-kpi"><span>Next 14d</span><strong>' + f.g14 + '</strong></div>' +
          '<div class="mini-kpi"><span>Next 30d</span><strong>' + f.g30 + '</strong></div>' +
          '<div class="mini-kpi"><span>Min Gap</span><strong>' + f.minGap + 'd</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="fatigue-bar-track"><div class="fatigue-bar-fill" style="width:' + f.score + '%;background:' + tone + ';"></div></div>' +
      '<div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;">' +
        (f.away30 > 0 ? (f.away30 + ' away trip(s) in the next 30 days. ') : 'All upcoming 30-day games are at home. ') +
        (f.minGap <= 3 ? 'Severe turnaround squeeze detected — watch rotation risk in Match Modifiers.' : 'Manageable recovery spacing across upcoming fixtures.') +
      '</div>';
  }

  /* ===================== FEATURE 3: GOAL-TIMING WINDOWS & LATE-DRAMA PROFILE ===================== */
  function parseMinuteInt(minStr) {
    var m = String(minStr || "").match(/\d+/);
    return m ? Number(m[0]) : 45;
  }

  function computeGoalTimingForClub(code) {
    var fm = window.PITCHIQ_FOTMOB_DATA;
    var matches = (fm && fm.pastMatches) ? fm.pastMatches : [];
    var scored = [0, 0, 0, 0, 0, 0];
    var conceded = [0, 0, 0, 0, 0, 0];
    var played = 0, htLeads = 0, htLeadWins = 0, htTrails = 0, htTrailPts = 0;

    matches.forEach(function (m) {
      if (m.home !== code && m.away !== code) return;
      played++;
      var isH = m.home === code;
      var side = isH ? "home" : "away";
      (m.events || []).forEach(function (ev) {
        if (ev.type !== "goal") return;
        var mn = parseMinuteInt(ev.min);
        var b = mn <= 15 ? 0 : (mn <= 30 ? 1 : (mn <= 45 ? 2 : (mn <= 60 ? 3 : (mn <= 75 ? 4 : 5))));
        if (ev.team === side) scored[b]++;
        else conceded[b]++;
      });

      var htParts = String(m.ht || "0 - 0").split("-").map(function (s) { return parseInt(s.trim(), 10) || 0; });
      var myHT = isH ? htParts[0] : htParts[1];
      var oppHT = isH ? htParts[1] : htParts[0];
      var myFT = isH ? m.hs : m.as;
      var oppFT = isH ? m.as : m.hs;
      if (myHT > oppHT) { htLeads++; if (myFT > oppFT) htLeadWins++; }
      else if (myHT < oppHT) { htTrails++; if (myFT > oppFT) htTrailPts += 3; else if (myFT === oppFT) htTrailPts += 1; }
    });

    var totS = scored.reduce(function (a, b) { return a + b; }, 0);
    var totC = conceded.reduce(function (a, b) { return a + b; }, 0);
    var lateShare = totS ? Math.round((scored[5] / totS) * 100) : 0;
    return { scored: scored, conceded: conceded, totS: totS, totC: totC, played: played, lateShare: lateShare, htLeads: htLeads, htLeadWins: htLeadWins, htTrails: htTrails, htTrailPts: htTrailPts };
  }

  function renderGoalTimingSVG(gt, title) {
    var labels = ["0–15'", "16–30'", "31–45+'", "46–60'", "61–75'", "76–90+'"];
    var maxV = Math.max(1, Math.max.apply(null, gt.scored.concat(gt.conceded)));
    var W = 440, H = 170, padL = 24, padB = 30, padT = 18;
    var gw = (W - padL - 12) / 6;
    var chartH = H - padB - padT;

    var bars = labels.map(function (lb, i) {
      var x0 = padL + i * gw;
      var hS = (gt.scored[i] / maxV) * chartH;
      var hC = (gt.conceded[i] / maxV) * chartH;
      return '<g>' +
        '<rect x="' + (x0 + 8).toFixed(1) + '" y="' + (padT + chartH - hS).toFixed(1) + '" width="20" height="' + Math.max(2, hS).toFixed(1) + '" rx="3" fill="var(--win)"/>' +
        '<text x="' + (x0 + 18).toFixed(1) + '" y="' + (padT + chartH - hS - 3).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="700" fill="var(--win)">' + gt.scored[i] + '</text>' +
        '<rect x="' + (x0 + 32).toFixed(1) + '" y="' + (padT + chartH - hC).toFixed(1) + '" width="20" height="' + Math.max(2, hC).toFixed(1) + '" rx="3" fill="var(--loss)" opacity="0.85"/>' +
        '<text x="' + (x0 + 42).toFixed(1) + '" y="' + (padT + chartH - hC - 3).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="700" fill="var(--loss)">' + gt.conceded[i] + '</text>' +
        '<text x="' + (x0 + 30).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="9.5" fill="var(--text-muted)">' + lb + '</text>' +
      '</g>';
    }).join("");

    return '<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:6px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
      '<span>' + esc(title) + '</span>' +
      '<span><span style="color:var(--win);">&#9632;</span> Scored (' + gt.totS + ') &nbsp;<span style="color:var(--loss);">&#9632;</span> Conceded (' + gt.totC + ')</span></div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;background:var(--bg-input);border:1px solid var(--border);border-radius:10px;">' +
      '<line x1="' + padL + '" y1="' + (padT + chartH) + '" x2="' + (W - 10) + '" y2="' + (padT + chartH) + '" stroke="var(--border)"/>' +
      bars + '</svg>';
  }

  function renderClubGoalTiming(code) {
    var wrap = document.getElementById("club-goal-timing-wrap");
    if (!wrap) return;
    var gt = computeGoalTimingForClub(code);
    if (!gt.played) {
      wrap.innerHTML = '<div style="color:var(--text-muted);font-size:12.5px;">Goal-timing windows will appear once matches for this club sync into Past Match Analysis.</div>';
      return;
    }
    var holdRate = gt.htLeads ? Math.round((gt.htLeadWins / gt.htLeads) * 100) + "%" : "—";
    wrap.innerHTML =
      renderGoalTimingSVG(gt, clubName(code) + " (" + gt.played + " analyzed matches)") +
      '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin-top:10px;">' +
        '<div class="mini-kpi"><span>Late Drama (76\')</span><strong>' + gt.lateShare + '% of goals</strong></div>' +
        '<div class="mini-kpi"><span>HT Lead Hold</span><strong>' + holdRate + ' (' + gt.htLeadWins + '/' + gt.htLeads + ')</strong></div>' +
        '<div class="mini-kpi"><span>Pts When Trailing HT</span><strong>' + gt.htTrailPts + ' pts</strong></div>' +
      '</div>';
  }

  /* ===================== FEATURE 4: TITLE RACE, TOP 4 & MAGIC NUMBER TRACKER ===================== */
  function renderRaceTracker(comp, chartEl, tblEl) {
    var proj = ENG.computeAnalyticalTable(comp, {});
    if (!proj.length) return;
    var contenders = raceGroup === "top" ? proj.slice(0, 5) : proj.slice(-5);
    var palette = ["#10b981", "#3b82f6", "#f59e0b", "#a855f7", "#ef4444"];
    var targetPts = comp === "UCL" ? (raceGroup === "top" ? 16 : 9) : (raceGroup === "top" ? (comp === "LL" ? 86 : 82) : 38);
    var targetLabel = comp === "UCL" ? (raceGroup === "top" ? "Top 8 Direct (16 pts)" : "Play-off Line (9 pts)") : (raceGroup === "top" ? ("Title Pace (" + targetPts + " pts)") : "Survival Safety (38 pts)");

    var baseMap = {};
    (DATA.standings[comp] || []).forEach(function (r) { baseMap[r.code] = r; });

    var maxLen = 1;
    var series = contenders.map(function (c, idx) {
      var start = baseMap[c.code] ? baseMap[c.code].pts : 0;
      var runIn = ENG.getClubRunIn(c.code).filter(function (g) { return g.comp === comp && (comp !== "UCL" || g.round <= 8); });
      var pts = [start], acc = start;
      runIn.forEach(function (g) { acc += g.expPts; pts.push(acc); });
      if (pts.length > maxLen) maxLen = pts.length;
      return { code: c.code, color: palette[idx % palette.length], pts: pts, rem: runIn.length, currPts: start, projPts: c.projPts };
    });

    var allVals = [targetPts];
    series.forEach(function (s) { s.pts.forEach(function (v) { allVals.push(v); }); });
    var minY = Math.max(0, Math.floor(Math.min.apply(null, allVals) - 4));
    var maxY = Math.ceil(Math.max.apply(null, allVals) + 4);
    var spanY = Math.max(1, maxY - minY);
    var W = 680, H = 250, padL = 42, padR = 24, padT = 18, padB = 30;
    var pw = W - padL - padR, ph = H - padT - padB;

    var ty = padT + ph - ((targetPts - minY) / spanY) * ph;
    var linesSVG = series.map(function (s) {
      var ptsStr = s.pts.map(function (v, i) {
        var x = padL + (i / Math.max(1, maxLen - 1)) * pw;
        var y = padT + ph - ((v - minY) / spanY) * ph;
        return x.toFixed(1) + "," + y.toFixed(1);
      }).join(" ");
      var lastV = s.pts[s.pts.length - 1];
      var lx = padL + ((s.pts.length - 1) / Math.max(1, maxLen - 1)) * pw;
      var ly = padT + ph - ((lastV - minY) / spanY) * ph;
      return '<polyline points="' + ptsStr + '" fill="none" stroke="' + s.color + '" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="4" fill="' + s.color + '"/>';
    }).join("");

    chartEl.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
        '<div><strong>' + (raceGroup === "top" ? "Title &amp; Qualification Race" : "Relegation / Elimination Battle") + ' — Points Pace Tracker</strong>' +
        '<div style="font-size:11.5px;color:var(--text-muted);">Benchmark: ' + esc(targetLabel) + '</div></div>' +
        '<div class="pill-row">' +
          '<button class="pill' + (raceGroup === "top" ? ' active' : '') + '" id="race-grp-top">Top 5 Race</button>' +
          '<button class="pill' + (raceGroup === "bottom" ? ' active' : '') + '" id="race-grp-bot">Bottom 5 Fight</button>' +
        '</div>' +
      '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;background:var(--bg-input);border-radius:10px;border:1px solid var(--border);">' +
        '<line x1="' + padL + '" y1="' + ty.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + ty.toFixed(1) + '" stroke="var(--draw)" stroke-dasharray="5 4" stroke-width="1.4"/>' +
        '<text x="' + (W - padR - 4) + '" y="' + (ty - 5).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="700" fill="var(--draw)">' + esc(targetLabel) + '</text>' +
        '<text x="' + (padL - 6) + '" y="' + (padT + 6) + '" text-anchor="end" font-size="10" fill="var(--text-dim)">' + maxY + '</text>' +
        '<text x="' + (padL - 6) + '" y="' + (padT + ph) + '" text-anchor="end" font-size="10" fill="var(--text-dim)">' + minY + '</text>' +
        linesSVG +
      '</svg>' +
      '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center;margin-top:8px;font-size:12px;">' +
        series.map(function (s) { var sc = DATA.clubs[s.code] || { short: s.code }; return '<span style="color:' + s.color + ';font-weight:700;">&#9679; ' + esc(sc.short) + ' (' + s.projPts.toFixed(1) + ')</span>'; }).join("") +
      '</div>';

    // Upcoming direct "Six-Pointer" clashes between these 5 clubs
    var codesSet = {};
    series.forEach(function (s) { codesSet[s.code] = true; });
    var sixPointers = DATA.fixtures.filter(function (f) {
      return f.comp === comp && (comp !== "UCL" || f.round <= 8) && codesSet[f.home] && codesSet[f.away];
    }).slice(0, 8);

    tblEl.innerHTML =
      '<div style="font-size:13px;font-weight:700;margin-bottom:8px;">Magic Number &amp; Points-Per-Game Needed</div>' +
      '<table class="data-table"><thead><tr><th>Club</th><th class="num">Current Pts</th><th class="num">Remaining</th><th class="num">Need for ' + targetPts + '</th><th class="num">PPG Required</th><th class="num">Projected Final</th></tr></thead><tbody>' +
      series.map(function (s) {
        var need = Math.max(0, targetPts - s.currPts);
        var ppg = s.rem > 0 ? (need / s.rem) : 0;
        var col = ppg <= 1.6 ? "var(--win)" : (ppg <= 2.2 ? "var(--draw)" : "var(--loss)");
        return '<tr><td><span style="display:inline-flex;align-items:center;gap:6px;">' + shield(s.code, 20) + '<strong>' + esc(clubName(s.code)) + '</strong></span></td>' +
          '<td class="num">' + s.currPts + '</td><td class="num">' + s.rem + '</td><td class="num"><strong>' + need + '</strong></td>' +
          '<td class="num" style="color:' + col + ';font-weight:800;">' + (need === 0 ? 'Safe' : ppg.toFixed(2)) + '</td>' +
          '<td class="num">' + s.projPts.toFixed(1) + '</td></tr>';
      }).join("") + '</tbody></table>' +
      (sixPointers.length ? (
        '<div style="margin-top:16px;"><div style="font-size:13px;font-weight:700;margin-bottom:8px;">Direct Six-Pointer Clashes Ahead</div>' +
        '<div class="six-ptr-grid">' + sixPointers.map(function (fx) {
          var pr = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round });
          return '<div class="slip-item" style="cursor:pointer;" data-race-fx="' + esc(fx.id) + '">' +
            '<div><div style="font-size:10.5px;color:var(--text-muted);">' + esc(ENG.formatRoundLabel(fx.comp, fx.round)) + ' &bull; ' + esc(fx.date) + '</div>' +
            '<div style="font-weight:700;">' + esc(clubName(fx.home)) + ' vs ' + esc(clubName(fx.away)) + '</div>' +
            '<div style="font-size:11px;color:var(--win);">' + pct(pr.pHome, 0) + ' / ' + pct(pr.pDraw, 0) + ' / ' + pct(pr.pAway, 0) + ' (Top ' + esc(pr.topScore.label) + ')</div></div>' +
            '<span class="mini-btn">Inspect</span></div>';
        }).join("") + '</div></div>'
      ) : '');

    document.getElementById("race-grp-top").addEventListener("click", function () { raceGroup = "top"; renderRaceTracker(comp, chartEl, tblEl); });
    document.getElementById("race-grp-bot").addEventListener("click", function () { raceGroup = "bottom"; renderRaceTracker(comp, chartEl, tblEl); });
    tblEl.querySelectorAll("[data-race-fx]").forEach(function (el) {
      el.addEventListener("click", function () { if (window.PitchIQShared) window.PitchIQShared.selectFixture(el.getAttribute("data-race-fx")); });
    });
  }

  /* ===================== FEATURE 5: PASSING NETWORK & TACTICAL CHEMISTRY SVG ===================== */
  function buildPassingNetworkSVG(m) {
    var h = DATA.clubs[m.home];
    var xi = (m.lineups && m.lineups.homeXI) || [];
    if (!xi.length) {
      return '<div class="card" style="text-align:center;color:var(--text-muted);padding:18px;">Passing network generates automatically once starting eleven lineups are synced for this match.</div>';
    }
    var W = 500, H = 310, pad = 20, pw = W - pad * 2, ph = H - pad * 2;
    var nodes = xi.map(function (pl, i) {
      var x = pad + (pl.x / 100) * pw;
      var y = pad + (pl.y / 100) * ph;
      return { pl: pl, x: x, y: y, r: Math.max(9, Math.min(18, (pl.r - 4.8) * 3.8)), idx: i };
    });

    // Connect nearest tactical neighbors (weighted by proximity & central playmaker bonus)
    var edges = [];
    for (var i = 0; i < nodes.length; i++) {
      var dists = [];
      for (var j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        var dx = nodes[i].x - nodes[j].x, dy = nodes[i].y - nodes[j].y;
        var d = Math.sqrt(dx * dx + dy * dy);
        dists.push({ j: j, d: d });
      }
      dists.sort(function (u, v) { return u.d - v.d; });
      dists.slice(0, 3).forEach(function (nb) {
        if (i < nb.j && nb.d < 220) {
          var wt = Math.max(1.2, 5.2 - nb.d / 45);
          edges.push({ a: nodes[i], b: nodes[nb.j], wt: wt });
        }
      });
    }

    var avgLineX = nodes.slice(1).reduce(function (s, n) { return s + n.x; }, 0) / Math.max(1, nodes.length - 1);
    var flankL = nodes.filter(function (n) { return n.pl.y < 35; }).length;
    var flankR = nodes.filter(function (n) { return n.pl.y > 65; }).length;
    var widthPct = Math.round((Math.max.apply(null, nodes.map(function (n) { return n.pl.y; })) - Math.min.apply(null, nodes.map(function (n) { return n.pl.y; }))));

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;border-radius:11px;border:1px solid var(--border);background:#0c2b1f;">' +
      '<rect x="' + pad + '" y="' + pad + '" width="' + pw + '" height="' + ph + '" fill="#0f3325" stroke="rgba(236,253,245,0.4)" stroke-width="1.3"/>' +
      '<line x1="' + (pad + pw / 2) + '" y1="' + pad + '" x2="' + (pad + pw / 2) + '" y2="' + (pad + ph) + '" stroke="rgba(236,253,245,0.35)"/>' +
      '<circle cx="' + (pad + pw / 2) + '" cy="' + (pad + ph / 2) + '" r="36" fill="none" stroke="rgba(236,253,245,0.35)"/>' +
      '<line x1="' + avgLineX.toFixed(1) + '" y1="' + pad + '" x2="' + avgLineX.toFixed(1) + '" y2="' + (pad + ph) + '" stroke="#facc15" stroke-dasharray="4 4" stroke-width="1.3" opacity="0.8"/>' +
      edges.map(function (e) {
        return '<line x1="' + e.a.x.toFixed(1) + '" y1="' + e.a.y.toFixed(1) + '" x2="' + e.b.x.toFixed(1) + '" y2="' + e.b.y.toFixed(1) + '" stroke="rgba(255,255,255,0.52)" stroke-width="' + e.wt.toFixed(1) + '" stroke-linecap="round"/>';
      }).join("") +
      nodes.map(function (n) {
        return '<g>' +
          '<circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + n.r.toFixed(1) + '" fill="' + h.color + '" stroke="#ffffff" stroke-width="2"/>' +
          '<text x="' + n.x.toFixed(1) + '" y="' + (n.y + 3.5).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">' + n.pl.r.toFixed(1) + '</text>' +
          '<text x="' + n.x.toFixed(1) + '" y="' + (n.y + n.r + 11).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#f8fafc">' + esc(n.pl.name) + '</text>' +
        '</g>';
      }).join("") +
      '</svg>' +
      '<div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin-top:8px;">' +
        '<div class="mini-kpi"><span>Avg Block Height</span><strong>' + Math.round(((avgLineX - pad) / pw) * 100) + '% pitch</strong></div>' +
        '<div class="mini-kpi"><span>Tactical Width</span><strong>' + widthPct + '% span</strong></div>' +
        '<div class="mini-kpi"><span>Build-Up Bias</span><strong>' + (flankL > flankR ? "Left Wing" : (flankR > flankL ? "Right Wing" : "Balanced")) + '</strong></div>' +
      '</div>';
    return svg;
  }

  /* ===================== FEATURE 6: SMART ALERTS BELL & MATCHDAY DIGEST ===================== */
  function buildSmartAlerts() {
    var alerts = [];
    // 1. High-confidence strong consensus upcoming matches (next 20 fixtures)
    DATA.fixtures.slice(0, 30).forEach(function (fx) {
      var pr = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral) });
      if (pr.confidence >= 0.68 && pr.ensemble && pr.ensemble.consensusLabel === "Strong Consensus") {
        alerts.push({
          type: "pick", tag: "Consensus Pick", color: "var(--win)",
          title: clubName(fx.home) + " vs " + clubName(fx.away),
          detail: pr.pickLabel + " (" + pct(pr.confidence, 0) + ") • Top " + pr.topScore.label + " • " + fx.date,
          action: function () { if (window.PitchIQShared) window.PitchIQShared.selectFixture(fx.id); }
        });
      } else if (pr.isUpsetAlert && alerts.length < 10) {
        alerts.push({
          type: "upset", tag: "Upset Watch", color: "var(--draw)",
          title: clubName(fx.home) + " vs " + clubName(fx.away),
          detail: "Tighter than Elo suggests — " + pr.pickLabel + " (" + pct(pr.confidence, 0) + ") • " + fx.date,
          action: function () { if (window.PitchIQShared) window.PitchIQShared.selectFixture(fx.id); }
        });
      }
    });

    // 2. Red-Zone Fixture Congestion alert for pinned or top clubs
    var checkCodes = (window.PitchIQV7 && window.PitchIQV7.getPinnedClub()) ? [window.PitchIQV7.getPinnedClub(), "ARS", "MCI", "RMA", "BAR"] : ["ARS", "MCI", "LIV", "RMA", "BAR"];
    var seenC = {};
    checkCodes.forEach(function (c) {
      if (seenC[c] || !DATA.clubs[c]) return;
      seenC[c] = true;
      var f = computeClubFatigue(c, DATA.asOf);
      if (f.level === "Red" || f.level === "High") {
        alerts.push({
          type: "fatigue", tag: f.level + " Load", color: "var(--loss)",
          title: clubName(c) + " Congestion Warning",
          detail: f.g14 + " games in next 14 days (min gap " + f.minGap + "d) — Fatigue Score " + f.score + "/100.",
          action: function () { if (window.PitchIQShared) window.PitchIQShared.openClub(c); }
        });
      }
    });

    // 3. Journal pending notice
    if (window.PitchIQV7 && window.PitchIQV7.getJournalSummary) {
      var js = window.PitchIQV7.getJournalSummary();
      var pend = js.entries.filter(function (e) { return e.status === "pending"; }).length;
      if (pend > 0) {
        alerts.push({
          type: "journal", tag: "Pick Journal", color: "var(--accent)",
          title: pend + " pending slip(s) tracking",
          detail: "Auto-grades as soon as final scores arrive via Live Sync.",
          action: function () { document.getElementById("open-slip-btn").click(); }
        });
      }
    }
    return alerts.slice(0, 10);
  }

  function renderAlertsPopover() {
    var box = document.getElementById("alerts-list");
    var badge = document.getElementById("alerts-badge");
    if (!box) return;
    var alerts = buildSmartAlerts();
    if (badge) {
      var unread = Math.max(0, alerts.length - seenAlertsCount);
      badge.textContent = String(alerts.length);
      badge.style.display = alerts.length > 0 ? "inline-grid" : "none";
      badge.classList.toggle("dimmed", unread === 0);
    }
    box.innerHTML = alerts.length ? alerts.map(function (al, i) {
      return '<div class="alert-row" data-al-idx="' + i + '">' +
        '<span class="tag" style="background:rgba(255,255,255,0.06);color:' + al.color + ';border:1px solid ' + al.color + ';">' + esc(al.tag) + '</span>' +
        '<div style="flex:1;min-width:0;"><strong>' + esc(al.title) + '</strong><div style="font-size:11px;color:var(--text-muted);">' + esc(al.detail) + '</div></div>' +
      '</div>';
    }).join("") : '<div style="color:var(--text-muted);font-size:12px;padding:12px;text-align:center;">No active alerts right now.</div>';

    box.querySelectorAll("[data-al-idx]").forEach(function (el) {
      el.addEventListener("click", function () {
        var al = alerts[Number(el.getAttribute("data-al-idx"))];
        closePopovers();
        if (al && al.action) al.action();
      });
    });
  }

  function copyMatchdayDigest() {
    var picks = DATA.fixtures.slice(0, 6).map(function (fx) {
      var pr = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round });
      return "• [" + fx.comp + "] " + clubName(fx.home) + " vs " + clubName(fx.away) + " (" + fx.date + ") — " + pr.pickLabel + " " + pct(pr.confidence, 0) + " | xG " + pr.lh.toFixed(2) + "-" + pr.la.toFixed(2) + " | Top " + pr.topScore.label;
    }).join("\n");
    var txt = "PitchIQ v8 Matchday Digest (" + DATA.asOf + ")\n" + picks;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast("Matchday digest copied to clipboard", "ok"); })
        .catch(function () { toast("Copy failed — clipboard blocked in this browser", "warn"); });
    } else {
      toast("Clipboard unavailable in this browser context", "warn");
    }
  }

  /* ===================== FEATURE 7: 66-CLUB POWER RANKINGS EXPLORER ===================== */
  function renderPowerRankings() {
    var wrap = document.getElementById("club-power-rankings");
    if (!wrap) return;
    var list = Object.keys(DATA.clubs).map(function (code) {
      var cl = DATA.clubs[code];
      var xgDiff = cl.attXG - cl.defXG;
      var formArr = (cl.form || "").split("");
      var formPts5 = formArr.reduce(function (a, ch) { return a + (ch === "W" ? 3 : ch === "D" ? 1 : 0); }, 0);
      var fat = computeClubFatigue(code, DATA.asOf);
      var power = Math.round(cl.elo * 0.48 + xgDiff * 115 + formPts5 * 9 + cl.poss * 2.2 + cl.press * 1.4 - 450);
      return { code: code, club: cl, xgDiff: xgDiff, formPts5: formPts5, fat: fat, power: power };
    });

    var filtered = list.filter(function (r) {
      if (prState.comp !== "ALL" && r.club.league !== prState.comp && !(prState.comp === "UCL" && r.club.inUCL)) return false;
      if (prState.chip === "ATT" && r.club.attXG < 1.8) return false;
      if (prState.chip === "DEF" && r.club.defXG > 1.25) return false;
      if (prState.chip === "HOT" && r.formPts5 < 11) return false;
      if (prState.search.trim()) {
        var q = prState.search.trim().toLowerCase();
        if (r.club.name.toLowerCase().indexOf(q) < 0 && r.code.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });

    filtered.sort(function (u, v) {
      if (prState.sort === "elo") return v.club.elo - u.club.elo;
      if (prState.sort === "xgd") return v.xgDiff - u.xgDiff;
      if (prState.sort === "form") return v.formPts5 - u.formPts5;
      if (prState.sort === "poss") return v.club.poss - u.club.poss;
      return v.power - u.power;
    });

    wrap.innerHTML =
      '<div class="card">' +
        '<div class="filter-bar" style="margin-bottom:12px;">' +
          '<div class="pill-row">' +
            [["ALL", "All " + Object.keys(DATA.clubs).length + " Clubs"], ["PL", "Premier League"], ["LL", "La Liga"], ["UCL", "Champions League"]].map(function (c) {
              return '<button class="pill' + (prState.comp === c[0] ? ' active' : '') + '" data-pr-comp="' + c[0] + '">' + c[1] + '</button>';
            }).join("") +
            [["ALL", "Any Style"], ["ATT", "Elite Attack (1.8+ xG)"], ["DEF", "Brick Wall (≤1.25 xGA)"], ["HOT", "On Fire (11+ pts)"]].map(function (c) {
              return '<button class="pill sig' + (prState.chip === c[0] ? ' active' : '') + '" data-pr-chip="' + c[0] + '">' + c[1] + '</button>';
            }).join("") +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1.5fr 1fr;gap:8px;">' +
            '<input id="pr-search" class="input" type="search" placeholder="Search club..." value="' + esc(prState.search) + '">' +
            '<select id="pr-sort" class="select">' +
              '<option value="power"' + (prState.sort === 'power' ? ' selected' : '') + '>Sort: Composite Power Score</option>' +
              '<option value="elo"' + (prState.sort === 'elo' ? ' selected' : '') + '>Sort: Elo Rating</option>' +
              '<option value="xgd"' + (prState.sort === 'xgd' ? ' selected' : '') + '>Sort: xG Difference / 90</option>' +
              '<option value="form"' + (prState.sort === 'form' ? ' selected' : '') + '>Sort: Last 5 Form Pts</option>' +
              '<option value="poss"' + (prState.sort === 'poss' ? ' selected' : '') + '>Sort: Possession %</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Club</th><th class="num">Power</th><th class="num">Elo</th><th class="num">xGD / 90</th><th class="num">Poss %</th><th>Form</th><th class="num">Fatigue</th></tr></thead><tbody>' +
          filtered.map(function (r, idx) {
            return '<tr style="cursor:pointer;" data-pr-open="' + r.code + '">' +
              '<td style="color:var(--text-dim);font-weight:700;">' + (idx + 1) + '</td>' +
              '<td><span style="display:inline-flex;align-items:center;gap:7px;">' + shield(r.code, 22) + '<strong>' + esc(r.club.name) + '</strong> <span style="font-size:10.5px;color:var(--text-dim);">' + r.club.league + '</span></span></td>' +
              '<td class="num"><strong style="color:var(--win);">' + r.power + '</strong></td>' +
              '<td class="num">' + r.club.elo + '</td>' +
              '<td class="num" style="color:' + (r.xgDiff >= 0 ? 'var(--win)' : 'var(--loss)') + ';">' + (r.xgDiff >= 0 ? '+' : '') + r.xgDiff.toFixed(2) + '</td>' +
              '<td class="num">' + r.club.poss.toFixed(1) + '%</td>' +
              '<td><div style="display:flex;gap:3px;">' + (r.club.form || "").split("").map(function (ch) { return '<span class="form-badge f-' + ch + '">' + ch + '</span>'; }).join("") + '</div></td>' +
              '<td class="num"><span class="fat-' + r.fat.level.toLowerCase() + '" style="font-weight:700;font-size:11.5px;">' + r.fat.score + ' (' + r.fat.level + ')</span></td>' +
            '</tr>';
          }).join("") +
        '</tbody></table></div>' +
      '</div>';

    wrap.querySelectorAll("[data-pr-comp]").forEach(function (b) { b.addEventListener("click", function () { prState.comp = b.getAttribute("data-pr-comp"); renderPowerRankings(); }); });
    wrap.querySelectorAll("[data-pr-chip]").forEach(function (b) { b.addEventListener("click", function () { prState.chip = b.getAttribute("data-pr-chip"); renderPowerRankings(); }); });
    wrap.querySelectorAll("[data-pr-open]").forEach(function (tr) {
      tr.addEventListener("click", function () {
        setClubSubTab("profile");
        if (window.PitchIQShared) window.PitchIQShared.openClub(tr.getAttribute("data-pr-open"));
      });
    });
    document.getElementById("pr-search").addEventListener("input", function (e) { prState.search = e.target.value; renderPowerRankings(); });
    document.getElementById("pr-sort").addEventListener("change", function (e) { prState.sort = e.target.value; renderPowerRankings(); });
  }

  function setClubSubTab(tab) {
    if (window.PitchIQV9 && window.PitchIQV9.setClubTab) {
      window.PitchIQV9.setClubTab(tab === "profile" ? "overview" : tab);
      return;
    }
    clubSubTab = tab;
  }

  /* ===================== KEYBOARD SHORTCUTS & INIT ===================== */
  function openShortcutsModal() {
    var m = document.getElementById("shortcuts-modal");
    if (m) m.classList.add("open");
  }

  function initV8() {
    applyUIPrefs();
    renderAlertsPopover();
    renderCompareDock();

    // Header popover buttons
    var stBtn = document.getElementById("open-settings-btn");
    if (stBtn) stBtn.addEventListener("click", function (e) { e.stopPropagation(); togglePopover("settings-popover"); });
    var alBtn = document.getElementById("open-alerts-btn");
    if (alBtn) alBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      seenAlertsCount = buildSmartAlerts().length;
      try { localStorage.setItem(ALERTS_KEY, String(seenAlertsCount)); } catch (err) {}
      renderAlertsPopover();
      togglePopover("alerts-popover");
    });

    var dgBtn = document.getElementById("copy-digest-btn");
    if (dgBtn) dgBtn.addEventListener("click", copyMatchdayDigest);

    var accSel = document.getElementById("pref-accent-sel");
    if (accSel) accSel.addEventListener("change", function (e) { setAccent(e.target.value); });
    var denSel = document.getElementById("pref-density-sel");
    if (denSel) denSel.addEventListener("change", function (e) { setDensity(e.target.value); });
    var scBtn = document.getElementById("open-shortcuts-btn");
    if (scBtn) scBtn.addEventListener("click", function () { closePopovers(); openShortcutsModal(); });
    var resetUIBtn = document.getElementById("reset-ui-btn");
    if (resetUIBtn) resetUIBtn.addEventListener("click", function () {
      uiPrefs = { accent: "emerald", density: "cozy", theme: "obsidian" };
      saveJSON(UI_KEY, uiPrefs);
      applyUIPrefs();
      var th = document.getElementById("theme-select");
      if (th) { th.value = "obsidian"; th.dispatchEvent(new Event("change")); }
      toast("UI reset to Floodlight Dark theme", "info");
    });

    // Club subtabs handled cleanly by PitchIQV9

    // Close modals & popovers
    document.addEventListener("click", function (e) {
      if (!e.target.closest("#settings-popover") && !e.target.closest("#open-settings-btn") &&
          !e.target.closest("#alerts-popover") && !e.target.closest("#open-alerts-btn")) {
        closePopovers();
      }
    });
    var cClose = document.getElementById("close-compare-btn");
    if (cClose) cClose.addEventListener("click", function () { var cm = document.getElementById("compare-modal"); if (cm) cm.classList.remove("open"); });
    var sClose = document.getElementById("close-shortcuts-btn");
    if (sClose) sClose.addEventListener("click", function () { var sm = document.getElementById("shortcuts-modal"); if (sm) sm.classList.remove("open"); });
    ["compare-modal", "shortcuts-modal"].forEach(function (mid) {
      var mEl = document.getElementById(mid);
      if (mEl) mEl.addEventListener("click", function (e) { if (e.target === mEl) mEl.classList.remove("open"); });
    });

    // Mobile bottom nav mirrors main nav
    document.querySelectorAll("[data-mob-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (window.PitchIQShared) window.PitchIQShared.setView(btn.getAttribute("data-mob-view"));
      });
    });

    // Keyboard shortcuts: 1-7 switch tabs, ? opens shortcuts sheet, J/K cycle fixture
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closePopovers();
        var cm = document.getElementById("compare-modal"); if (cm) cm.classList.remove("open");
        var sm = document.getElementById("shortcuts-modal"); if (sm) sm.classList.remove("open");
        return;
      }
      var tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "?") { openShortcutsModal(); return; }
      var viewKeys = { "1": "matches", "2": "past", "3": "players", "4": "table", "5": "clubs", "6": "value", "7": "h2h" };
      if (viewKeys[e.key] && window.PitchIQShared) {
        window.PitchIQShared.setView(viewKeys[e.key]);
        return;
      }
      if ((e.key.toLowerCase() === "j" || e.key.toLowerCase() === "k") && window.PitchIQShared && window.PitchIQShared.stepFixture) {
        window.PitchIQShared.stepFixture(e.key.toLowerCase() === "j" ? 1 : -1);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", initV8);

  window.PitchIQV8 = {
    toast: toast,
    isInCompare: isInCompare,
    toggleCompare: toggleCompare,
    openCompareModal: openCompareModal,
    computeClubFatigue: computeClubFatigue,
    renderClubFatigueCard: renderClubFatigueCard,
    renderClubGoalTiming: renderClubGoalTiming,
    renderRaceTracker: renderRaceTracker,
    buildPassingNetworkSVG: buildPassingNetworkSVG,
    getLineupMode: function () { return lineupMode; },
    setLineupMode: function (m) { lineupMode = m; },
    renderAlertsPopover: renderAlertsPopover,
    renderPowerRankings: renderPowerRankings,
    setClubSubTab: setClubSubTab,
    syncMobileNav: function (view) {
      document.querySelectorAll("[data-mob-view]").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-mob-view") === view);
      });
    },
    invalidateFatigue: function () { _fatigueCache = {}; }
  };
})();
