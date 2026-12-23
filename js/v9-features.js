/* PitchIQ Version 9 Clean Suite — AI Scout Briefing, You vs. PitchIQ Game, What-If Monte Carlo,
 * Club Form & Elo Trend, Player Efficiency Matrix, Saved Filter Presets & Matchweek Thrillers Exporter.
 */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var ENG = window.PitchIQEngine;

  var PICKS_KEY = "pitchiq_user_picks_v9";
  var PRESETS_KEY = "pitchiq_filter_presets_v9";

  function loadJSON(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || "null") || fb; } catch (e) { return fb; }
  }
  function saveJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  var userPicks = loadJSON(PICKS_KEY, {});     // fixtureId -> { h, a, comp, home, away, date, aiH, aiA }
  var savedPresets = loadJSON(PRESETS_KEY, []); // [{ name, comp, signal, club, month, round, search }]
  if (!Array.isArray(savedPresets)) savedPresets = [];

  var aiBriefingsCache = null;
  var aiBriefingsTried = false;

  var drawerMode = "";         // "" | "insights" | "marquee" | "thrillers" | "picks"
  var filtersExpanded = false;
  var clubTab = "overview";    // "overview" | "trends" | "matrix" | "runin" | "rankings"
  var thrillerRound = "NEXT";
  var thrillerComp = "PL";
  var playerMode = "list";     // "list" | "awards" | "efficiency"
  var effAxes = { x: "xg", y: "goals" };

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
  function toast(msg, type) {
    if (window.PitchIQV8 && window.PitchIQV8.toast) window.PitchIQV8.toast(msg, type);
  }
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ===================== OPTIONAL AI BRIEFINGS FETCHER (./ai-briefings.json) ===================== */
  function loadAIBriefingsOnce(cb) {
    if (aiBriefingsTried) { if (cb) cb(aiBriefingsCache); return; }
    aiBriefingsTried = true;
    if (location.protocol !== "http:" && location.protocol !== "https:") {
      if (cb) cb(null);
      return;
    }
    fetch("./ai-briefings.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("missing"); return r.json(); })
      .then(function (j) {
        aiBriefingsCache = (j && j.briefings) ? j : null;
        if (cb) cb(aiBriefingsCache);
      })
      .catch(function () {
        aiBriefingsCache = null;
        if (cb) cb(null);
      });
  }

  /* ===================== FEATURE 1: AI SCOUT BRIEFING ===================== */
  function buildBriefingHTML(fx, pred) {
    var h = DATA.clubs[fx.home], a = DATA.clubs[fx.away];
    var fatH = (window.PitchIQV8 && window.PitchIQV8.computeClubFatigue) ? window.PitchIQV8.computeClubFatigue(fx.home, fx.date) : { level: "Fresh", score: 25 };
    var fatA = (window.PitchIQV8 && window.PitchIQV8.computeClubFatigue) ? window.PitchIQV8.computeClubFatigue(fx.away, fx.date) : { level: "Fresh", score: 25 };

    var aiHit = aiBriefingsCache && aiBriefingsCache.briefings && aiBriefingsCache.briefings[fx.id];
    var aiBlock = "";
    if (aiHit && aiHit.text) {
      aiBlock =
        '<div class="v9-brief-ai">' +
          '<div class="v9-brief-tag">Match Notes &middot; ' + esc(aiHit.model || "Desk") + '</div>' +
          '<p style="margin:4px 0 0;font-size:12.5px;line-height:1.5;">' + esc(aiHit.text) + '</p>' +
        '</div>';
    }

    var fav = pred.favSide === "home" ? h.name : (pred.favSide === "away" ? a.name : "neither side clearly");
    var marginTxt = pred.confidence >= 0.65 ? "commanding edge" : (pred.confidence >= 0.50 ? "moderate edge" : "razor-thin toss-up");
    var totalExp = pred.lh + pred.la;
    var tempoNote = totalExp >= 3.1 ? "an open, high-event match (" + totalExp.toFixed(2) + " expected goals combined)"
      : (totalExp <= 2.25 ? "a tight, low-margin tactical contest (" + totalExp.toFixed(2) + " expected goals)" : "a balanced tempo (" + totalExp.toFixed(2) + " expected goals)");

    var styleNote = "";
    if ((h.press || 60) - (a.poss || 50) >= 12) {
      styleNote = h.short + "'s aggressive press could disrupt " + a.short + "'s build-up early.";
    } else if ((a.poss || 50) - (h.poss || 50) >= 8) {
      styleNote = a.short + " profiles as the heavier ball-dominant side (" + a.poss.toFixed(0) + "% vs " + h.poss.toFixed(0) + "% avg possession).";
    } else {
      styleNote = "Possession styles look closely matched (" + h.poss.toFixed(0) + "% vs " + a.poss.toFixed(0) + "%), making transitions decisive.";
    }

    var fatigueNote = (fatH.level === "Red" || fatA.level === "Red")
      ? ("Schedule watch: " + (fatH.level === "Red" ? h.short + " (" + fatH.score + "/100)" : "") + (fatH.level === "Red" && fatA.level === "Red" ? " and " : "") + (fatA.level === "Red" ? a.short + " (" + fatA.score + "/100)" : "") + " face heavy congestion around kickoff.")
      : "Neither club shows extreme short-term fixture congestion around this date.";

    var leanTag = pred.ensemble ? pred.ensemble.consensusLabel : "Ensemble v3";
    var userPick = userPicks[fx.id];

    return aiBlock +
      '<div class="v9-brief-box">' +
        '<div class="v9-brief-head">' +
          '<span class="v9-brief-tag">Match Read</span>' +
          '<span class="tag tag-override">' + esc(leanTag) + '</span>' +
        '</div>' +
        '<p class="v9-brief-copy">Model v3 gives <strong>' + esc(fav) + '</strong> a ' + marginTxt + ' (' + pct(pred.confidence, 1) + ') in ' + tempoNote + ', anchored on top scoreline <strong>' + esc(pred.topScore.label) + '</strong>.</p>' +
        '<p class="v9-brief-copy" style="margin-top:6px;">' + esc(styleNote) + ' ' + esc(fatigueNote) + '</p>' +
        '<div class="v9-mini-row">' +
          '<div class="mini-kpi"><span>Elo Diff</span><strong>' + ((h.elo - a.elo) >= 0 ? "+" : "") + (h.elo - a.elo) + '</strong></div>' +
          '<div class="mini-kpi"><span>Clean Sheet</span><strong>' + pct(pred.cleanSheets.home, 0) + ' / ' + pct(pred.cleanSheets.away, 0) + '</strong></div>' +
          '<div class="mini-kpi"><span>Over 2.5</span><strong>' + pct(pred.overs.o25, 0) + '</strong></div>' +
          '<div class="mini-kpi"><span>BTTS</span><strong>' + pct(pred.btts, 0) + '</strong></div>' +
        '</div>' +
      '</div>' +
      ((window.PitchIQV15 && window.PitchIQV15.buildMetricsBarsHTML) ? window.PitchIQV15.buildMetricsBarsHTML(fx, pred) : '') +
      '<div class="v9-quickpick-box">' +
        '<div style="font-size:11.5px;font-weight:700;">Your Score Call <span style="color:var(--text-dim);font-weight:500;">(vs. Model ' + esc(pred.topScore.label) + ')</span></div>' +
        '<div style="display:flex;align-items:center;gap:6px;">' +
          '<input id="v9-pick-h" class="score-inp" type="number" min="0" max="15" value="' + (userPick ? userPick.h : pred.topScore.home) + '">' +
          '<span>–</span>' +
          '<input id="v9-pick-a" class="score-inp" type="number" min="0" max="15" value="' + (userPick ? userPick.a : pred.topScore.away) + '">' +
          '<button id="v9-pick-save" class="btn-win" style="padding:5px 10px;font-size:11.5px;">' + (userPick ? 'Update' : 'Lock Pick') + '</button>' +
          (userPick ? '<button id="v9-pick-del" class="btn-ghost" style="padding:5px 8px;font-size:11.5px;">Remove</button>' : '') +
        '</div>' +
      '</div>';
  }

  /* ===================== FEATURE 2: YOU vs. PITCHIQ PREDICTOR GAME ===================== */
  function saveUserPick(fx, hScore, aScore, pred) {
    userPicks[fx.id] = {
      h: Math.max(0, Math.min(15, parseInt(hScore, 10) || 0)),
      a: Math.max(0, Math.min(15, parseInt(aScore, 10) || 0)),
      comp: fx.comp, home: fx.home, away: fx.away, date: fx.date,
      aiH: pred.topScore.home, aiA: pred.topScore.away
    };
    saveJSON(PICKS_KEY, userPicks);
    toast("Prediction locked: " + fx.home + " " + userPicks[fx.id].h + "–" + userPicks[fx.id].a + " " + fx.away, "ok");
  }

  function removeUserPick(fxId) {
    delete userPicks[fxId];
    saveJSON(PICKS_KEY, userPicks);
    toast("Prediction removed", "info");
  }

  function gradeOutcome(ph, pa, ah, aa) {
    if (ph === ah && pa === aa) return { pts: 3, lbl: "Exact" };
    var pRes = ph > pa ? 1 : (ph < pa ? -1 : 0);
    var aRes = ah > aa ? 1 : (ah < aa ? -1 : 0);
    if (pRes === aRes) return { pts: 1, lbl: "Result" };
    return { pts: 0, lbl: "Miss" };
  }

  function getPredictorScoreboard() {
    var fm = window.PITCHIQ_FOTMOB_DATA;
    var past = (fm && fm.pastMatches) ? fm.pastMatches : [];
    var rows = [];
    var myPts = 0, aiPts = 0, settled = 0, exacts = 0;

    Object.keys(userPicks).forEach(function (fid) {
      var pk = userPicks[fid];
      var found = past.find(function (m) {
        function pMs(ds) { if (!ds || typeof ds !== "string") return NaN; var p = ds.split("-").map(Number); return (p.length === 3 && p[0]) ? new Date(p[0], p[1] - 1, p[2]).getTime() : Date.parse(ds); }
        return m.comp === pk.comp && m.home === pk.home && m.away === pk.away &&
          Math.abs(pMs(m.date) - pMs(pk.date || m.date)) <= 7 * 86400000;
      });
      if (found) {
        var mg = gradeOutcome(pk.h, pk.a, found.hs, found.as);
        var ag = gradeOutcome(pk.aiH, pk.aiA, found.hs, found.as);
        myPts += mg.pts; aiPts += ag.pts; settled++;
        if (mg.pts === 3) exacts++;
        rows.push({ fid: fid, pk: pk, status: "settled", actual: found.hs + "–" + found.as, myPts: mg.pts, myLbl: mg.lbl, aiPts: ag.pts });
      } else {
        rows.push({ fid: fid, pk: pk, status: "pending", actual: "TBD", myPts: 0, myLbl: "Pending", aiPts: 0 });
      }
    });
    rows.sort(function (u, v) { return (u.pk.date || "").localeCompare(v.pk.date || ""); });
    return { rows: rows, total: rows.length, settled: settled, myPts: myPts, aiPts: aiPts, exacts: exacts };
  }

  function renderMyPicksPanel(wrap) {
    if (!wrap) return;
    var sb = getPredictorScoreboard();
    var lead = sb.myPts > sb.aiPts ? "You lead!" : (sb.myPts < sb.aiPts ? "PitchIQ leads" : (sb.settled ? "All square" : "Waiting on results"));

    wrap.innerHTML =
      '<div class="card v9-drawer-card">' +
        '<div class="card-title" style="margin-bottom:10px;">' +
          '<span>Matchday Score Challenge</span>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<span class="tag tag-override">' + esc(lead) + '</span>' +
            (sb.total ? '<button id="v9-clear-picks" class="mini-btn">Clear All</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="v9-mini-row" style="margin-bottom:10px;">' +
          '<div class="mini-kpi"><span>Your Points</span><strong style="color:var(--win);">' + sb.myPts + '</strong></div>' +
          '<div class="mini-kpi"><span>Model Points</span><strong style="color:var(--accent);">' + sb.aiPts + '</strong></div>' +
          '<div class="mini-kpi"><span>Exact Scores</span><strong>' + sb.exacts + '</strong></div>' +
          '<div class="mini-kpi"><span>Locked / Graded</span><strong>' + sb.total + ' / ' + sb.settled + '</strong></div>' +
        '</div>' +
        ((window.PitchIQV15 && window.PitchIQV15.buildPicksSummaryHTML)
          ? window.PitchIQV15.buildPicksSummaryHTML(sb.rows.map(function (r) {
              return { comp: r.pk.comp, home: r.pk.home, away: r.pk.away, uh: r.pk.h, ua: r.pk.a, status: r.status === "settled" ? (r.myPts > 0 ? "win" : "loss") : "pending" };
            }))
          : '') +
        (sb.rows.length ? '<div class="table-wrap" style="max-height:240px;overflow-y:auto;"><table class="data-table"><thead><tr><th>Match</th><th class="num">You</th><th class="num">Model</th><th class="num">Actual</th><th>Status</th></tr></thead><tbody>' +
          sb.rows.map(function (r) {
            return '<tr style="cursor:pointer;" data-jump-pick="' + esc(r.fid) + '">' +
              '<td><strong>' + esc(r.pk.home) + ' vs ' + esc(r.pk.away) + '</strong> <span style="font-size:10.5px;color:var(--text-dim);">' + esc(r.pk.date) + '</span></td>' +
              '<td class="num"><strong>' + r.pk.h + '–' + r.pk.a + '</strong></td>' +
              '<td class="num" style="color:var(--text-muted);">' + r.pk.aiH + '–' + r.pk.aiA + '</td>' +
              '<td class="num">' + esc(r.actual) + '</td>' +
              '<td><span class="tag ' + (r.myPts === 3 ? 'tag-override' : (r.myPts === 1 ? 'tag-ucl' : 'tag-neutral')) + '">' + esc(r.myLbl) + (r.status === "settled" ? (' +' + r.myPts) : '') + '</span></td></tr>';
          }).join("") +
        '</tbody></table></div>'
        : '<div style="font-size:12.5px;color:var(--text-muted);text-align:center;padding:12px;">Click any fixture card, open the <strong>Brief</strong> tab, and hit <strong>Lock Pick</strong> (3 points for exact score, 1 point for correct result). Picks auto-grade once results sync.</div>') +
      '</div>';

    var clr = document.getElementById("v9-clear-picks");
    if (clr) clr.addEventListener("click", function () { userPicks = {}; saveJSON(PICKS_KEY, userPicks); renderMyPicksPanel(wrap); toast("Cleared all saved score picks", "info"); });
    wrap.querySelectorAll("[data-jump-pick]").forEach(function (tr) {
      tr.addEventListener("click", function () { if (window.PitchIQShared) window.PitchIQShared.selectFixture(tr.getAttribute("data-jump-pick")); });
    });
  }

  /* ===================== FEATURE 3: SINGLE-MATCH WHAT-IF MONTE CARLO ===================== */
  function runMatchWhatIf(pred, runs) {
    runs = runs || 1000;
    var margins = { h2: 0, h1: 0, d: 0, a1: 0, a2: 0 };
    var scoreCounts = {};
    var totGoals = 0;
    var firstGoalSum = 0;
    var firstGoalN = 0;

    for (var i = 0; i < runs; i++) {
      var gh = ENG.samplePoisson(pred.lh);
      var ga = ENG.samplePoisson(pred.la);
      totGoals += gh + ga;
      var diff = gh - ga;
      if (diff >= 2) margins.h2++;
      else if (diff === 1) margins.h1++;
      else if (diff === 0) margins.d++;
      else if (diff === -1) margins.a1++;
      else margins.a2++;

      var key = gh + "–" + ga;
      scoreCounts[key] = (scoreCounts[key] || 0) + 1;
      if (gh + ga > 0) {
        // Exponential first-goal arrival approximation
        var rate = (pred.lh + pred.la) / 90;
        var fg = Math.min(92, Math.max(1, Math.round(-Math.log(Math.max(0.01, Math.random())) / rate)));
        firstGoalSum += fg;
        firstGoalN++;
      }
    }
    var avgFirst = firstGoalN ? Math.round(firstGoalSum / firstGoalN) : 0;
    var topSim = Object.keys(scoreCounts).map(function (k) { return { label: k, pct: scoreCounts[k] / runs }; })
      .sort(function (u, v) { return v.pct - u.pct; }).slice(0, 4);

    return {
      runs: runs,
      margins: {
        h2: margins.h2 / runs, h1: margins.h1 / runs, d: margins.d / runs,
        a1: margins.a1 / runs, a2: margins.a2 / runs
      },
      avgGoals: totGoals / runs,
      avgFirstGoalMin: avgFirst,
      topSim: topSim
    };
  }

  function buildWhatIfHTML(fx, pred) {
    var h = DATA.clubs[fx.home], a = DATA.clubs[fx.away];
    var sim = runMatchWhatIf(pred, 1000);
    var rows = [
      [h.short + " by 2+", sim.margins.h2, "var(--win)"],
      [h.short + " by 1", sim.margins.h1, "rgba(16,185,129,0.68)"],
      ["Draw", sim.margins.d, "var(--draw)"],
      [a.short + " by 1", sim.margins.a1, "rgba(59,130,246,0.68)"],
      [a.short + " by 2+", sim.margins.a2, "var(--accent)"]
    ];

    return '<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;">1,000 live Poisson draws at current modifiers (xG ' + pred.lh.toFixed(2) + ' – ' + pred.la.toFixed(2) + '):</div>' +
      '<div class="v9-margin-list">' +
        rows.map(function (r) {
          return '<div class="v9-margin-row">' +
            '<span>' + esc(r[0]) + '</span>' +
            '<div class="v9-margin-track"><div style="width:' + Math.min(100, r[1] * 100).toFixed(1) + '%;background:' + r[2] + ';"></div></div>' +
            '<strong>' + pct(r[1], 1) + '</strong>' +
          '</div>';
        }).join("") +
      '</div>' +
      '<div class="v9-mini-row" style="margin:10px 0;">' +
        '<div class="mini-kpi"><span>Avg Total Goals</span><strong>' + sim.avgGoals.toFixed(2) + '</strong></div>' +
        '<div class="mini-kpi"><span>Avg 1st Goal</span><strong>' + (sim.avgFirstGoalMin ? (sim.avgFirstGoalMin + "'") : "0–0") + '</strong></div>' +
        '<div class="mini-kpi"><span>Sim Mode</span><strong>' + esc(sim.topSim[0] ? sim.topSim[0].label : "—") + '</strong></div>' +
        '<div class="mini-kpi"><span>Mode Share</span><strong>' + (sim.topSim[0] ? pct(sim.topSim[0].pct, 1) : "—") + '</strong></div>' +
      '</div>' +
      '<div class="v9-sim-box" id="v9-kickoff-out">Roll a randomized full-time outcome based on live probabilities:</div>' +
      '<div style="display:flex;gap:8px;margin-top:8px;">' +
        '<button id="v9-sim-kickoff" class="btn-primary" style="flex:1;">Simulate Kickoff</button>' +
        '<button id="v9-sim-rerun" class="btn-ghost" style="flex:0.7;">Re-run 1,000</button>' +
      '</div>';
  }

  /* ===================== FEATURE 4: CLUB FORM MOMENTUM & xG TREND CHART ===================== */
  function renderClubFormTrend(code) {
    var wrap = document.getElementById("club-form-trend-wrap");
    if (!wrap) return;
    var fm = window.PITCHIQ_FOTMOB_DATA;
    var matches = ((fm && fm.pastMatches) ? fm.pastMatches : []).filter(function (m) {
      return m.home === code || m.away === code;
    }).sort(function (u, v) { return u.date.localeCompare(v.date); });

    if (!matches.length) {
      wrap.innerHTML = '<div style="color:var(--text-muted);font-size:12.5px;">No completed 2026–27 matches logged for ' + esc(clubName(code)) + ' yet. Matches appear here automatically once synced.</div>';
      return;
    }

    var W = 680, H = 220, padL = 36, padR = 20, padT = 22, padB = 34;
    var pw = W - padL - padR, ph = H - padT - padB;
    var vals = matches.map(function (m) {
      var isH = m.home === code;
      var gf = isH ? m.hs : m.as;
      var ga = isH ? m.as : m.hs;
      var xgF = (m.stats && m.stats.xg) ? Number(isH ? m.stats.xg[0] : m.stats.xg[1]) : gf;
      var xgA = (m.stats && m.stats.xg) ? Number(isH ? m.stats.xg[1] : m.stats.xg[0]) : ga;
      return { m: m, gf: gf, ga: ga, xgF: xgF, xgA: xgA, gd: gf - ga, xgd: xgF - xgA, opp: isH ? m.away : m.home, venue: isH ? "H" : "A" };
    });

    var maxAbs = Math.max(2, Math.ceil(Math.max.apply(null, vals.map(function (v) { return Math.max(Math.abs(v.gd), Math.abs(v.xgd)); }))));
    var midY = padT + ph / 2;

    var ptsXG = vals.map(function (v, i) {
      var x = padL + (vals.length === 1 ? pw / 2 : (i / (vals.length - 1)) * pw);
      var y = midY - (v.xgd / maxAbs) * (ph / 2 - 4);
      return x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");

    var bars = vals.map(function (v, i) {
      var x = padL + (vals.length === 1 ? pw / 2 : (i / (vals.length - 1)) * pw);
      var bh = (Math.abs(v.gd) / maxAbs) * (ph / 2 - 4);
      var y = v.gd >= 0 ? (midY - bh) : midY;
      var col = v.gd > 0 ? "var(--win)" : (v.gd < 0 ? "var(--loss)" : "var(--draw)");
      return '<g style="cursor:pointer;" data-tr-match="' + esc(v.m.id) + '">' +
        '<title>' + esc(v.m.date) + ' vs ' + esc(clubName(v.opp)) + ' (' + v.venue + '): ' + v.gf + '–' + v.ga + ' | xGD ' + (v.xgd >= 0 ? '+' : '') + v.xgd.toFixed(2) + '</title>' +
        '<rect x="' + (x - 9).toFixed(1) + '" y="' + y.toFixed(1) + '" width="18" height="' + Math.max(4, bh).toFixed(1) + '" rx="3" fill="' + col + '" opacity="0.55"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="9" fill="var(--text-muted)">' + esc(v.opp) + '</text>' +
      '</g>';
    }).join("");

    var dots = vals.map(function (v, i) {
      var x = padL + (vals.length === 1 ? pw / 2 : (i / (vals.length - 1)) * pw);
      var y = midY - (v.xgd / maxAbs) * (ph / 2 - 4);
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.5" fill="var(--accent)" stroke="var(--bg)" stroke-width="1.5"/>';
    }).join("");

    var avgXG = vals.reduce(function (s, v) { return s + v.xgF; }, 0) / vals.length;
    var avgXGA = vals.reduce(function (s, v) { return s + v.xgA; }, 0) / vals.length;
    var ptsSum = vals.reduce(function (s, v) { return s + (v.gd > 0 ? 3 : (v.gd === 0 ? 1 : 0)); }, 0);

    wrap.innerHTML =
      '<div class="v9-mini-row" style="margin-bottom:10px;">' +
        '<div class="mini-kpi"><span>Analyzed Games</span><strong>' + vals.length + '</strong></div>' +
        '<div class="mini-kpi"><span>Points Earned</span><strong style="color:var(--win);">' + ptsSum + ' (' + (ptsSum / vals.length).toFixed(2) + '/g)</strong></div>' +
        '<div class="mini-kpi"><span>Avg xG For</span><strong>' + avgXG.toFixed(2) + '</strong></div>' +
        '<div class="mini-kpi"><span>Avg xG Against</span><strong>' + avgXGA.toFixed(2) + '</strong></div>' +
      '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;background:var(--bg-input);border:1px solid var(--border);border-radius:10px;">' +
        '<line x1="' + padL + '" y1="' + midY.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + midY.toFixed(1) + '" stroke="var(--border)" stroke-dasharray="4 4"/>' +
        '<text x="' + (padL - 6) + '" y="' + (padT + 8) + '" text-anchor="end" font-size="9.5" fill="var(--text-dim)">+' + maxAbs + '</text>' +
        '<text x="' + (padL - 6) + '" y="' + (midY + 3) + '" text-anchor="end" font-size="9.5" fill="var(--text-dim)">0</text>' +
        '<text x="' + (padL - 6) + '" y="' + (padT + ph) + '" text-anchor="end" font-size="9.5" fill="var(--text-dim)">–' + maxAbs + '</text>' +
        bars +
        (vals.length > 1 ? '<polyline points="' + ptsXG + '" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round"/>' : '') +
        dots +
      '</svg>' +
      '<div style="font-size:11px;color:var(--text-muted);margin-top:6px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
        '<span>Bars = Actual goal margin &bull; Line = Expected goal margin</span><span>Click any bar to open full match report</span>' +
      '</div>';

    wrap.querySelectorAll("[data-tr-match]").forEach(function (g) {
      g.addEventListener("click", function () { if (window.PitchIQFotMob) window.PitchIQFotMob.openMatch(g.getAttribute("data-tr-match")); });
    });
  }

  /* ===================== FEATURE 5: PLAYER EFFICIENCY SCATTER MATRIX ===================== */
  function renderPlayerEfficiencyMatrix(wrap) {
    var fm = window.PITCHIQ_FOTMOB_DATA;
    if (!wrap || !fm || !Array.isArray(fm.players)) return;
    var players = fm.players.filter(function (p) { return p.pos !== "GK"; });
    var axisDefs = {
      xg: "Expected Goals (xG)",
      goals: "Actual Goals",
      xa: "Expected Assists (xA)",
      assists: "Actual Assists",
      shots90: "Shots / 90",
      keyPasses90: "Key Passes / 90",
      passAcc: "Pass Accuracy (%)",
      rating: "Season Rating"
    };
    var xK = effAxes.x, yK = effAxes.y;
    var xs = players.map(function (p) { return Number(p[xK] || 0); });
    var ys = players.map(function (p) { return Number(p[yK] || 0); });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var spX = Math.max(0.1, maxX - minX), spY = Math.max(0.1, maxY - minY);
    var W = 640, H = 310, pad = 44;

    // Reference parity line for finishing (goals vs xG, assists vs xA)
    var diag = "";
    if ((xK === "xg" && yK === "goals") || (xK === "xa" && yK === "assists")) {
      var lo = Math.max(minX, minY), hi = Math.min(maxX, maxY);
      var lx1 = pad + ((lo - minX) / spX) * (W - pad * 2);
      var ly1 = (H - pad) - ((lo - minY) / spY) * (H - pad * 2);
      var lx2 = pad + ((hi - minX) / spX) * (W - pad * 2);
      var ly2 = (H - pad) - ((hi - minY) / spY) * (H - pad * 2);
      diag = '<line x1="' + lx1.toFixed(1) + '" y1="' + ly1.toFixed(1) + '" x2="' + lx2.toFixed(1) + '" y2="' + ly2.toFixed(1) + '" stroke="var(--win)" stroke-dasharray="4 4" opacity="0.55"/>';
    }

    var dots = players.map(function (p) {
      var xv = Number(p[xK] || 0), yv = Number(p[yK] || 0);
      var px = pad + ((xv - minX) / spX) * (W - pad * 2);
      var py = (H - pad) - ((yv - minY) / spY) * (H - pad * 2);
      var col = p.pos === "FW" ? "#10b981" : (p.pos === "MID" ? "#3b82f6" : "#f59e0b");
      var showLbl = p.rating >= 8.15 || xv > minX + spX * 0.72 || yv > minY + spY * 0.72;
      return '<g style="cursor:pointer;" data-eff-pl="' + esc(p.id) + '">' +
        '<title>' + esc(p.name) + ' (' + esc(p.club) + ') — ' + axisDefs[xK] + ': ' + xv.toFixed(1) + ' | ' + axisDefs[yK] + ': ' + yv.toFixed(1) + '</title>' +
        '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (showLbl ? 6.5 : 4.5) + '" fill="' + col + '" stroke="var(--bg)" stroke-width="1.2" opacity="0.88"/>' +
        (showLbl ? '<text x="' + px.toFixed(1) + '" y="' + (py - 8).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="700" fill="var(--text)">' + esc(p.name.split(" ").slice(-1)[0]) + '</text>' : '') +
      '</g>';
    }).join("");

    function opts(sel) {
      return Object.keys(axisDefs).map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(axisDefs[k]) + '</option>'; }).join("");
    }

    wrap.innerHTML =
      '<div class="card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
          '<div><strong>Player Efficiency Matrix</strong><div style="font-size:11px;color:var(--text-muted);">Click any dot to open heatmap &amp; season radar</div></div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<select id="eff-x" class="ctrl-select">' + opts(xK) + '</select>' +
            '<select id="eff-y" class="ctrl-select">' + opts(yK) + '</select>' +
          '</div>' +
        '</div>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;background:var(--bg-input);border:1px solid var(--border);border-radius:10px;">' +
          '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="var(--border)"/>' +
          '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="var(--border)"/>' +
          diag + dots +
          '<text x="' + (W / 2) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" fill="var(--text-muted)" font-weight="700">' + esc(axisDefs[xK]) + '</text>' +
          '<text x="15" y="' + (H / 2) + '" text-anchor="middle" font-size="10.5" fill="var(--text-muted)" font-weight="700" transform="rotate(-90 15 ' + (H / 2) + ')">' + esc(axisDefs[yK]) + '</text>' +
        '</svg>' +
        '<div style="display:flex;gap:14px;justify-content:center;font-size:11px;color:var(--text-muted);margin-top:8px;">' +
          '<span><span style="color:#10b981;">&#9679;</span> Forwards</span>' +
          '<span><span style="color:#3b82f6;">&#9679;</span> Midfielders</span>' +
          '<span><span style="color:#f59e0b;">&#9679;</span> Defenders</span>' +
          (diag ? '<span>Above dashed line = outperforming expected output</span>' : '') +
        '</div>' +
      '</div>';

    document.getElementById("eff-x").addEventListener("change", function (e) { effAxes.x = e.target.value; renderPlayerEfficiencyMatrix(wrap); });
    document.getElementById("eff-y").addEventListener("change", function (e) { effAxes.y = e.target.value; renderPlayerEfficiencyMatrix(wrap); });
    wrap.querySelectorAll("[data-eff-pl]").forEach(function (g) {
      g.addEventListener("click", function () { if (window.PitchIQFotMob) window.PitchIQFotMob.openPlayer(g.getAttribute("data-eff-pl")); });
    });
  }

  /* ===================== FEATURE 6: SAVED FILTER PRESETS ===================== */
  function renderPresetChips() {
    var row = document.getElementById("v9-preset-chips");
    if (!row) return;
    if (!savedPresets.length) {
      row.innerHTML = "";
      row.style.display = "none";
      return;
    }
    row.style.display = "flex";
    row.innerHTML = savedPresets.map(function (p, idx) {
      return '<span class="v9-preset-chip">' +
        '<button data-pre-load="' + idx + '">' + esc(p.name) + '</button>' +
        '<button class="v9-pre-x" data-pre-del="' + idx + '" aria-label="Remove preset">&times;</button>' +
      '</span>';
    }).join("");

    row.querySelectorAll("[data-pre-load]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = savedPresets[Number(b.getAttribute("data-pre-load"))];
        if (p && window.PitchIQShared && window.PitchIQShared.applyFilterPreset) {
          window.PitchIQShared.applyFilterPreset(p);
          toast("Loaded preset: " + p.name, "ok");
        }
      });
    });
    row.querySelectorAll("[data-pre-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        savedPresets.splice(Number(b.getAttribute("data-pre-del")), 1);
        saveJSON(PRESETS_KEY, savedPresets);
        renderPresetChips();
      });
    });
  }

  function saveCurrentPreset(filterObj) {
    var parts = [];
    if (filterObj.comp !== "ALL") parts.push(filterObj.comp);
    if (filterObj.club !== "ALL") parts.push(filterObj.club);
    if (filterObj.signal !== "ALL") parts.push(filterObj.signal);
    if (filterObj.round !== "ALL") parts.push("R" + filterObj.round);
    if (filterObj.search) parts.push('"' + filterObj.search.slice(0, 12) + '"');
    var label = parts.length ? parts.join(" • ") : "All Fixtures";
    if (savedPresets.some(function (x) { return x.name === label; })) {
      toast("Preset already saved", "warn"); return;
    }
    if (savedPresets.length >= 6) savedPresets.shift();
    savedPresets.push(Object.assign({ name: label }, filterObj));
    saveJSON(PRESETS_KEY, savedPresets);
    renderPresetChips();
    toast("Saved filter preset: " + label, "ok");
  }

  /* ===================== FEATURE 7: MATCHWEEK THRILLERS, CLEAN SHEETS & EXPORTS ===================== */
  function getThrillerRows() {
    var compFxs = DATA.fixtures.filter(function (f) { return f.comp === thrillerComp; });
    var rounds = {};
    compFxs.forEach(function (f) { rounds[f.round] = true; });
    var rKeys = Object.keys(rounds).map(Number).sort(function (a, b) { return a - b; });
    var rnd = thrillerRound === "NEXT" ? (rKeys[0] || 17) : Number(thrillerRound);
    if (rKeys.indexOf(rnd) < 0) rnd = rKeys[0] || 17;

    var rows = compFxs.filter(function (f) { return Number(f.round) === rnd; }).map(function (fx) {
      var pr = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral) });
      return {
        fx: fx, pr: pr,
        totXG: pr.lh + pr.la,
        maxCS: Math.max(pr.cleanSheets.home, pr.cleanSheets.away),
        csClub: pr.cleanSheets.home >= pr.cleanSheets.away ? fx.home : fx.away,
        mismatch: Math.abs(((DATA.clubs[fx.home] && DATA.clubs[fx.home].elo) || 1650) - ((DATA.clubs[fx.away] && DATA.clubs[fx.away].elo) || 1650))
      };
    });
    rows.sort(function (u, v) { return v.totXG - u.totXG; });
    return { rKeys: rKeys, rnd: rnd, rows: rows };
  }

  function renderThrillersPanel(wrap) {
    if (!wrap) return;
    var data = getThrillerRows();
    var topCS = data.rows.slice().sort(function (u, v) { return v.maxCS - u.maxCS; })[0];
    var topGap = data.rows.slice().sort(function (u, v) { return v.mismatch - u.mismatch; })[0];

    wrap.innerHTML =
      '<div class="card v9-drawer-card">' +
        '<div class="card-title" style="flex-wrap:wrap;margin-bottom:10px;">' +
          '<span>Matchweek Thriller Index &amp; Clean-Sheet Board</span>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
            '<select id="thr-comp" class="ctrl-select">' +
              [{ code: "PL", name: "Premier League" }, { code: "LL", name: "La Liga" }, { code: "UCL", name: "Champions League" }]
                .filter(function (c) { return DATA.fixtures.some(function (f) { return f.comp === c.code; }); })
                .map(function (c) { return '<option value="' + esc(c.code) + '"' + (thrillerComp === c.code ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join("") +
            '</select>' +
            '<select id="thr-rnd" class="ctrl-select">' +
              data.rKeys.map(function (rk) { return '<option value="' + rk + '"' + (rk === data.rnd ? ' selected' : '') + '>' + esc(ENG.formatRoundLabel(thrillerComp, rk)) + '</option>'; }).join("") +
            '</select>' +
            '<button id="thr-md" class="mini-btn">Copy Markdown</button>' +
            '<button id="thr-csv" class="mini-btn">CSV</button>' +
          '</div>' +
        '</div>' +
        '<div class="v9-mini-row" style="margin-bottom:10px;">' +
          '<div class="mini-kpi"><span>Top Goal-Fest</span><strong>' + (data.rows[0] ? (esc(data.rows[0].fx.home) + ' vs ' + esc(data.rows[0].fx.away) + ' (' + data.rows[0].totXG.toFixed(2) + ')') : '—') + '</strong></div>' +
          '<div class="mini-kpi"><span>Clean-Sheet Lock</span><strong>' + (topCS ? (esc(topCS.csClub) + ' (' + pct(topCS.maxCS, 0) + ')') : '—') + '</strong></div>' +
          '<div class="mini-kpi"><span>Biggest Mismatch</span><strong>' + (topGap ? (esc(topGap.fx.home) + '/' + esc(topGap.fx.away) + ' (' + topGap.mismatch + ' Elo)') : '—') + '</strong></div>' +
          '<div class="mini-kpi"><span>Fixtures Ranked</span><strong>' + data.rows.length + '</strong></div>' +
        '</div>' +
        '<div class="table-wrap" style="max-height:240px;overflow-y:auto;"><table class="data-table"><thead><tr><th>Fixture</th><th class="num">Exp. Goals</th><th class="num">BTTS %</th><th class="num">Over 2.5</th><th class="num">Best CS</th><th class="num">Pick</th></tr></thead><tbody>' +
          data.rows.map(function (r) {
            return '<tr style="cursor:pointer;" data-thr-fx="' + esc(r.fx.id) + '">' +
              '<td><strong>' + esc(r.fx.home) + ' vs ' + esc(r.fx.away) + '</strong> <span style="font-size:10px;color:var(--text-dim);">' + esc(r.fx.date) + '</span></td>' +
              '<td class="num" style="color:var(--win);font-weight:800;">' + r.totXG.toFixed(2) + '</td>' +
              '<td class="num">' + pct(r.pr.btts, 0) + '</td>' +
              '<td class="num">' + pct(r.pr.overs.o25, 0) + '</td>' +
              '<td class="num">' + esc(r.csClub) + ' ' + pct(r.maxCS, 0) + '</td>' +
              '<td class="num"><strong>' + esc(r.pr.topScore.label) + '</strong></td></tr>';
          }).join("") +
        '</tbody></table></div>' +
      '</div>';

    document.getElementById("thr-comp").addEventListener("change", function (e) { thrillerComp = e.target.value; thrillerRound = "NEXT"; renderThrillersPanel(wrap); });
    document.getElementById("thr-rnd").addEventListener("change", function (e) { thrillerRound = e.target.value; renderThrillersPanel(wrap); });
    document.getElementById("thr-md").addEventListener("click", function () {
      var md = "| Match | Date | Exp. Goals | Over 2.5 | BTTS | Top Score |\n|---|---|---|---|---|---|\n" +
        data.rows.map(function (r) {
          return "| " + r.fx.home + " vs " + r.fx.away + " | " + r.fx.date + " | " + r.totXG.toFixed(2) + " | " + pct(r.pr.overs.o25, 0) + " | " + pct(r.pr.btts, 0) + " | " + r.pr.topScore.label + " |";
        }).join("\n");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).then(function () { toast("Markdown table copied!", "ok"); }).catch(function () { toast("Clipboard blocked", "warn"); });
      } else { toast("Clipboard unavailable", "warn"); }
    });
    document.getElementById("thr-csv").addEventListener("click", function () {
      var csv = "Fixture,Date,TotalXG,Over25Pct,BTTSPct,TopScore\n" +
        data.rows.map(function (r) {
          return [r.fx.home + " vs " + r.fx.away, r.fx.date, r.totXG.toFixed(2), (r.pr.overs.o25 * 100).toFixed(1), (r.pr.btts * 100).toFixed(1), r.pr.topScore.label].join(",");
        }).join("\n");
      downloadBlob(new Blob([csv], { type: "text/csv" }), "pitchiq-" + thrillerComp.toLowerCase() + "-r" + data.rnd + "-thrillers.csv");
    });
    wrap.querySelectorAll("[data-thr-fx]").forEach(function (tr) {
      tr.addEventListener("click", function () { if (window.PitchIQShared) window.PitchIQShared.selectFixture(tr.getAttribute("data-thr-fx")); });
    });
  }

  /* ===================== CLEAN WORKSPACE CONTROLLERS ===================== */
  function setMatchesDrawer(mode) {
    drawerMode = (drawerMode === mode) ? "" : mode;
    document.querySelectorAll("[data-m-drawer]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-m-drawer") === drawerMode);
    });
    var map = {
      insights: document.getElementById("model-backtest-panel"),
      marquee: document.getElementById("spotlight-strip"),
      thrillers: document.getElementById("v9-thrillers-wrap"),
      picks: document.getElementById("v9-mypicks-wrap")
    };
    Object.keys(map).forEach(function (k) {
      if (!map[k]) return;
      map[k].style.display = (k === drawerMode) ? (k === "marquee" ? "grid" : "block") : "none";
    });
    if (drawerMode === "thrillers") renderThrillersPanel(map.thrillers);
    if (drawerMode === "picks") renderMyPicksPanel(map.picks);
  }

  function setClubTab(tab) {
    clubTab = tab;
    document.querySelectorAll("[data-club-subtab]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-club-subtab") === tab);
    });
    var panes = {
      overview: document.getElementById("club-pane-overview"),
      trends: document.getElementById("club-pane-trends"),
      matrix: document.getElementById("club-pane-matrix"),
      runin: document.getElementById("club-pane-runin"),
      rankings: document.getElementById("club-power-rankings")
    };
    var hdrCard = document.getElementById("club-header-card");
    if (hdrCard) hdrCard.style.display = tab === "rankings" ? "none" : "block";
    Object.keys(panes).forEach(function (k) {
      if (!panes[k]) return;
      panes[k].style.display = (k === tab) ? "block" : "none";
    });
    if (tab === "rankings" && window.PitchIQV8) window.PitchIQV8.renderPowerRankings();
  }

  function setPlayerMode(mode) {
    playerMode = mode;
    document.querySelectorAll("[data-pl-mode]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-pl-mode") === mode);
    });
    var plList = document.getElementById("pl-list");
    var awWrap = document.getElementById("player-awards-wrap");
    var effWrap = document.getElementById("player-eff-wrap");
    var cmpWrap = document.getElementById("v15-pl-compare-wrap");
    if (plList) plList.style.display = mode === "list" ? "block" : "none";
    if (awWrap) {
      awWrap.style.display = mode === "awards" ? "block" : "none";
      if (mode === "awards" && window.PitchIQV7) window.PitchIQV7.renderPlayerAwardsAndXI(awWrap);
    }
    if (effWrap) {
      effWrap.style.display = mode === "efficiency" ? "block" : "none";
      if (mode === "efficiency") renderPlayerEfficiencyMatrix(effWrap);
    }
    if (cmpWrap) {
      cmpWrap.style.display = mode === "compare" ? "block" : "none";
      if (mode === "compare" && window.PitchIQV15 && window.PitchIQV15.renderPlayerCompare) window.PitchIQV15.renderPlayerCompare(cmpWrap);
    }
  }

  function initV9() {
    loadAIBriefingsOnce();
    renderPresetChips();

    document.querySelectorAll("[data-m-drawer]").forEach(function (btn) {
      btn.addEventListener("click", function () { setMatchesDrawer(btn.getAttribute("data-m-drawer")); });
    });

    var fltBtn = document.getElementById("toggle-adv-filters");
    var fltBody = document.getElementById("adv-filter-panel");
    if (fltBtn && fltBody) {
      fltBtn.addEventListener("click", function () {
        filtersExpanded = !filtersExpanded;
        fltBody.style.display = filtersExpanded ? "grid" : "none";
        fltBtn.classList.toggle("active", filtersExpanded);
      });
    }

    var savePreBtn = document.getElementById("v9-save-preset-btn");
    if (savePreBtn) {
      savePreBtn.addEventListener("click", function () {
        if (window.PitchIQShared && window.PitchIQShared.getCurrentFilters) {
          saveCurrentPreset(window.PitchIQShared.getCurrentFilters());
        }
      });
    }

    var rstPreBtn = document.getElementById("v9-reset-filters-btn");
    if (rstPreBtn) {
      rstPreBtn.addEventListener("click", function () {
        if (window.PitchIQShared && window.PitchIQShared.applyFilterPreset) {
          window.PitchIQShared.applyFilterPreset({ comp: "ALL", signal: "ALL", club: "ALL", month: "ALL", round: "ALL", search: "" });
          toast("Filters reset", "info");
        }
      });
    }

    document.querySelectorAll("[data-club-subtab]").forEach(function (b) {
      b.addEventListener("click", function () { setClubTab(b.getAttribute("data-club-subtab")); });
    });

    document.querySelectorAll("[data-pl-mode]").forEach(function (b) {
      b.addEventListener("click", function () { setPlayerMode(b.getAttribute("data-pl-mode")); });
    });
  }

  document.addEventListener("DOMContentLoaded", initV9);

  window.PitchIQV9 = {
    buildBriefingHTML: buildBriefingHTML,
    buildWhatIfHTML: buildWhatIfHTML,
    saveUserPick: saveUserPick,
    removeUserPick: removeUserPick,
    getUserPick: function (id) { return userPicks[id] || null; },
    renderClubFormTrend: renderClubFormTrend,
    renderPlayerEfficiencyMatrix: renderPlayerEfficiencyMatrix,
    setClubTab: setClubTab,
    setPlayerMode: setPlayerMode,
    setMatchesDrawer: setMatchesDrawer,
    loadAIBriefingsOnce: loadAIBriefingsOnce,
    refreshActiveDrawer: function () {
      if (drawerMode === "thrillers") renderThrillersPanel(document.getElementById("v9-thrillers-wrap"));
      if (drawerMode === "picks") renderMyPicksPanel(document.getElementById("v9-mypicks-wrap"));
    },
    getMatchesDrawer: function () { return drawerMode; }
  };
})();
