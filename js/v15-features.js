/* PitchIQ v15 — Focused Intelligence Suite (Core 3: PL, LL, UCL)
 * Includes:
 *  - Strict local-time "This Week" Ticker + empty state jump
 *  1. Matchup Key Metrics Comparison Bars (Match Inspector -> Brief)
 *  2. Smart Form Momentum Strip (Matches & Clubs)
 *  3. High-Conviction Quick-Filters helper (Locks / Goals / BTTS / Upset Watch)
 *  4. Side-by-Side Player Quick Compare (Players)
 *  5. Goal-Timing & Late-Drama Indicator (Match Inspector)
 *  6. Saved Picks Tracker Summary (Matches -> My Picks)
 */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var FM = window.PITCHIQ_FOTMOB_DATA;
  var ENG = window.PitchIQEngine;
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  var compareIds = ["", ""];

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeClub(code) {
    if (DATA && DATA.clubs && DATA.clubs[code]) return DATA.clubs[code];
    return { code: code || "?", name: code || "Unknown", short: code || "TBD", league: "PL", color: "#475569", color2: "#94a3b8", elo: 1500, attXG: 1.3, defXG: 1.3, poss: 50, press: 50, form: "", formPts: 0, sot: 4, corners: 5, cards: 2 };
  }

  function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== "string") return null;
    var p = dateStr.split("-").map(Number);
    if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
    var d = new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  function getTodayStart() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  }

  function fmtShortDate(d) {
    return MONTHS[d.getMonth()] + " " + d.getDate();
  }

  function fmtDayISO(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function buildPastKeySet() {
    var set = {};
    var list = (FM && Array.isArray(FM.pastMatches)) ? FM.pastMatches : [];
    list.forEach(function (m) {
      if (!m) return;
      set[m.comp + "|" + m.home + "|" + m.away + "|" + m.date] = true;
    });
    return set;
  }

  function isFixtureCompleted(fx, pastKeys) {
    if (!fx) return true;
    if (pastKeys[fx.comp + "|" + fx.home + "|" + fx.away + "|" + fx.date]) return true;
    return false;
  }

  /* Strict "This Week" ticker: todayStart <= fixtureDate <= todayStart + 7 days, excluding pastMatches */
  function renderTicker() {
    var strip = document.getElementById("v15-ticker-strip");
    var rangeEl = document.getElementById("v15-week-range");
    if (!strip) return;

    var todayStart = getTodayStart();
    var weekEnd = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() + 7, 23, 59, 59, 999);
    var rangeLabel = fmtShortDate(todayStart) + " – " + fmtShortDate(weekEnd);
    if (rangeEl) rangeEl.textContent = "This Week • " + rangeLabel;

    var pastKeys = buildPastKeySet();
    var fixtures = (DATA && Array.isArray(DATA.fixtures)) ? DATA.fixtures : [];

    var inWeek = fixtures.filter(function (fx) {
      if (!fx || isFixtureCompleted(fx, pastKeys)) return false;
      var d = parseLocalDate(fx.date);
      if (!d) return false;
      return d.getTime() >= todayStart.getTime() && d.getTime() <= weekEnd.getTime();
    }).sort(function (a, b) {
      return (a.date + " " + (a.timeIST || "00:00")).localeCompare(b.date + " " + (b.timeIST || "00:00"));
    });

    if (!inWeek.length) {
      var upcoming = fixtures.filter(function (fx) {
        if (!fx || isFixtureCompleted(fx, pastKeys)) return false;
        var d = parseLocalDate(fx.date);
        return d && d.getTime() > weekEnd.getTime();
      }).sort(function (a, b) {
        return (a.date + " " + (a.timeIST || "00:00")).localeCompare(b.date + " " + (b.timeIST || "00:00"));
      });
      var nextDate = upcoming.length ? upcoming[0].date : "";
      var nextLabel = nextDate ? fmtShortDate(parseLocalDate(nextDate)) : "";
      strip.innerHTML =
        '<div class="v15-ticker-empty">' +
          '<span>No fixtures scheduled in the next 7 days (' + esc(rangeLabel) + ').</span>' +
          (nextDate
            ? '<button type="button" class="btn btn-sm btn-primary" id="v15-jump-next-md">Next Matchday (' + esc(nextLabel) + ')</button>'
            : '') +
        '</div>';
      var jumpBtn = document.getElementById("v15-jump-next-md");
      if (jumpBtn && nextDate) {
        jumpBtn.addEventListener("click", function () {
          var nextFx = upcoming[0];
          var mSel = document.getElementById("filter-month");
          if (mSel && nextFx) {
            var mk = nextDate.slice(0, 7);
            var hasOpt = Array.prototype.some.call(mSel.options, function (o) { return o.value === mk; });
            mSel.value = hasOpt ? mk : "ALL";
            mSel.dispatchEvent(new Event("change"));
          }
          var firstCard = document.querySelector("#fixture-list .fx-row, #fixture-list .fixture-card");
          if (firstCard && firstCard.scrollIntoView) firstCard.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      }
      return;
    }

    var tz = (window.PitchIQShared && window.PitchIQShared.getState && window.PitchIQShared.getState().tz) || "IST";
    var cards = inWeek.slice(0, 14).map(function (fx) {
      var pred = ENG && ENG.predictMatch ? ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg }) : null;
      var ko = ENG && ENG.formatKickoff ? ENG.formatKickoff(fx.date, fx.timeIST || "01:30", tz) : { dateLabel: fx.date, timeLabel: fx.timeIST || "" };
      var shortDay = ko.dateLabel.split(" ").slice(0, 2).join(" ");
      var hc = safeClub(fx.home), ac = safeClub(fx.away);
      var edgeLabel = "";
      if (pred) {
        var fav = pred.favSide === "home" ? fx.home : (pred.favSide === "away" ? fx.away : "Draw");
        edgeLabel = fav + " " + Math.round(pred.confidence * 100) + "%";
      }
      return '<button type="button" class="v15-ticker-card" data-ticker-id="' + esc(fx.id) + '">' +
        '<div class="v15-tk-top">' +
          '<span class="v15-tk-comp v15-comp-' + esc(fx.comp.toLowerCase()) + '">' + esc(fx.comp) + '</span>' +
          '<span class="v15-tk-time num">' + esc(shortDay) + ' · ' + esc((ko.timeLabel || "").split(" ")[0]) + '</span>' +
        '</div>' +
        '<div class="v15-tk-match">' +
          '<span class="v15-tk-dot" style="background:' + esc(hc.color) + '"></span>' +
          '<strong>' + esc(fx.home) + '</strong>' +
          '<span class="v15-tk-vs">vs</span>' +
          '<strong>' + esc(fx.away) + '</strong>' +
          '<span class="v15-tk-dot" style="background:' + esc(ac.color) + '"></span>' +
        '</div>' +
        (edgeLabel ? '<div class="v15-tk-edge num">' + esc(edgeLabel) + (pred && pred.topScore ? ' · ' + esc(pred.topScore.label) : '') + '</div>' : '') +
      '</button>';
    }).join("");

    strip.innerHTML = cards;
    strip.querySelectorAll("[data-ticker-id]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-ticker-id");
        if (window.PitchIQShared && window.PitchIQShared.openFixtureById) {
          window.PitchIQShared.openFixtureById(id);
        }
      });
    });
  }

  /* Feature 1: Matchup Key Metrics Comparison Bars (Home vs Away) */
  function buildMetricsBarsHTML(fx, pred) {
    if (!fx) return "";
    var h = safeClub(fx.home);
    var a = safeClub(fx.away);

    function formPtsFromStr(str, fallback) {
      var s = String(str || "").toUpperCase().replace(/[^WDL]/g, "").slice(-5);
      var pts = 0;
      for (var i = 0; i < s.length; i++) pts += (s[i] === "W" ? 3 : (s[i] === "D" ? 1 : 0));
      return s.length ? pts : Number(fallback || 0);
    }

    var hForm = formPtsFromStr(h.form, h.formPts);
    var aForm = formPtsFromStr(a.form, a.formPts);

    var hPoss = pred && pred.stats ? pred.stats.possH : Number(h.poss || 50);
    var aPoss = pred && pred.stats ? pred.stats.possA : Number(a.poss || 50);

    var rows = [
      { label: "Elo Rating", hv: Number(h.elo || 1500), av: Number(a.elo || 1500), fmt: function (v) { return Math.round(v); }, higherBetter: true },
      { label: "Attack xG", hv: Number(h.attXG || 1.3), av: Number(a.attXG || 1.3), fmt: function (v) { return v.toFixed(2); }, higherBetter: true },
      { label: "Defense xGA", hv: Number(h.defXG || 1.3), av: Number(a.defXG || 1.3), fmt: function (v) { return v.toFixed(2); }, higherBetter: false },
      { label: "Possession %", hv: hPoss, av: aPoss, fmt: function (v) { return v.toFixed(1) + "%"; }, higherBetter: true },
      { label: "Pressing Index", hv: Number(h.press || 60), av: Number(a.press || 60), fmt: function (v) { return Math.round(v); }, higherBetter: true },
      { label: "Recent Form (L5)", hv: hForm, av: aForm, fmt: function (v) { return Number(v).toFixed(0) + " pts"; }, higherBetter: true }
    ];

    var body = rows.map(function (r) {
      var sum = Math.max(0.01, Math.abs(r.hv) + Math.abs(r.av));
      var hShare = Math.max(12, Math.min(88, (r.hv / sum) * 100));
      var aShare = 100 - hShare;
      var hWin = r.higherBetter ? (r.hv > r.av) : (r.hv < r.av);
      var aWin = r.higherBetter ? (r.av > r.hv) : (r.av < r.hv);
      return '<div class="v15-cmp-row">' +
        '<div class="v15-cmp-meta">' +
          '<span class="num v15-cmp-val ' + (hWin ? 'is-lead' : '') + '">' + esc(r.fmt(r.hv)) + '</span>' +
          '<span class="v15-cmp-lbl">' + esc(r.label) + (r.higherBetter ? '' : ' <small>(lower better)</small>') + '</span>' +
          '<span class="num v15-cmp-val ' + (aWin ? 'is-lead' : '') + '">' + esc(r.fmt(r.av)) + '</span>' +
        '</div>' +
        '<div class="v15-cmp-track">' +
          '<div class="v15-cmp-bar-h ' + (hWin ? 'is-lead' : '') + '" style="width:' + hShare.toFixed(1) + '%"></div>' +
          '<div class="v15-cmp-bar-a ' + (aWin ? 'is-lead' : '') + '" style="width:' + aShare.toFixed(1) + '%"></div>' +
        '</div>' +
      '</div>';
    }).join("");

    return '<div class="v15-metrics-box">' +
      '<div class="v15-metrics-head">' +
        '<strong>' + esc(fx.home) + ' vs ' + esc(fx.away) + ' Key Metrics</strong>' +
        '<span class="muted" style="font-size:11px;">Home vs Away Baseline</span>' +
      '</div>' +
      body +
    '</div>';
  }

  /* Feature 2: Smart Form Momentum Strip (color-coded L5 badges + trend arrow) */
  function buildFormMomentumHTML(formStr, compact) {
    var clean = String(formStr || "").toUpperCase().replace(/[^WDL]/g, "").slice(-5);
    if (!clean) return "";
    var pts = function (ch) { return ch === "W" ? 3 : (ch === "D" ? 1 : 0); };
    var arrow = "→", cls = "steady", title = "Steady form";
    if (clean.length >= 4) {
      var prev = clean.slice(0, clean.length - 3);
      var recent = clean.slice(-3);
      var prevAvg = prev.split("").reduce(function (s, c) { return s + pts(c); }, 0) / Math.max(1, prev.length);
      var recAvg = recent.split("").reduce(function (s, c) { return s + pts(c); }, 0) / 3;
      if (recAvg - prevAvg >= 0.6) { arrow = "↑"; cls = "up"; title = "Rising form (last 3 vs prior 2)"; }
      else if (prevAvg - recAvg >= 0.6) { arrow = "↓"; cls = "down"; title = "Dipping form (last 3 vs prior 2)"; }
    }
    var pills = clean.split("").map(function (ch) {
      var c = ch === "W" ? "w" : (ch === "D" ? "d" : "l");
      return '<span class="v15-fm-b v15-fm-' + c + '">' + ch + '</span>';
    }).join("");
    return '<span class="v15-momentum ' + (compact ? 'is-compact' : '') + '" title="' + esc(title) + '">' +
      pills +
      '<span class="v15-fm-arrow v15-tr-' + cls + '" aria-label="' + esc(title) + '">' + arrow + '</span>' +
    '</span>';
  }

  /* Feature 3: High-Conviction Quick-Filter Matcher */
  function matchesQuickFilter(pred, qf) {
    if (!qf || qf === "ALL") return true;
    if (!pred) return false;
    if (qf === "LOCK") return pred.confidence >= 0.65;
    if (qf === "GOALS") return pred.overs && pred.overs.o25 >= 0.60;
    if (qf === "BTTS") return pred.btts >= 0.56;
    if (qf === "UPSET") return Boolean(pred.isUpsetAlert);
    return true;
  }

  /* Feature 4: Side-by-Side Player Quick Compare (Players view) */
  function getPer90(p, val) {
    var mins = Math.max(90, Number(p.mins || 0));
    return (Number(val || 0) / mins) * 90;
  }

  function renderPlayerCompare(wrap) {
    if (!wrap) return;
    var players = (FM && Array.isArray(FM.players)) ? FM.players.slice().sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); }) : [];
    if (players.length < 2) {
      wrap.innerHTML = '<div class="empty-state">Not enough players available to compare.</div>';
      return;
    }
    if (!compareIds[0] || !players.some(function (p) { return p.id === compareIds[0]; })) compareIds[0] = players[0].id;
    if (!compareIds[1] || !players.some(function (p) { return p.id === compareIds[1]; }) || compareIds[1] === compareIds[0]) {
      compareIds[1] = players[1].id;
    }

    var p1 = players.find(function (p) { return p.id === compareIds[0]; }) || players[0];
    var p2 = players.find(function (p) { return p.id === compareIds[1]; }) || players[1];
    var c1 = safeClub(p1.club), c2 = safeClub(p2.club);

    function opts(selId) {
      return players.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === selId ? ' selected' : '') + '>' +
          esc(p.name) + ' (' + esc(p.club) + ' · ' + esc(p.pos) + ' · ' + Number(p.rating || 0).toFixed(2) + ')' +
        '</option>';
      }).join("");
    }

    var metrics = [
      { label: "Season Rating", v1: Number(p1.rating || 0), v2: Number(p2.rating || 0), fmt: function (v) { return v.toFixed(2); } },
      { label: "Goals", v1: Number(p1.goals || 0), v2: Number(p2.goals || 0), fmt: function (v) { return Math.round(v); } },
      { label: "Assists", v1: Number(p1.assists || 0), v2: Number(p2.assists || 0), fmt: function (v) { return Math.round(v); } },
      { label: "xG", v1: Number(p1.xg || 0), v2: Number(p2.xg || 0), fmt: function (v) { return v.toFixed(2); } },
      { label: "xA", v1: Number(p1.xa || 0), v2: Number(p2.xa || 0), fmt: function (v) { return v.toFixed(2); } },
      { label: "Shots / 90", v1: Number(p1.shots90 || 0), v2: Number(p2.shots90 || 0), fmt: function (v) { return v.toFixed(2); } },
      { label: "G+A / 90", v1: getPer90(p1, (p1.goals || 0) + (p1.assists || 0)), v2: getPer90(p2, (p2.goals || 0) + (p2.assists || 0)), fmt: function (v) { return v.toFixed(2); } },
      { label: "xGI / 90", v1: getPer90(p1, (p1.xg || 0) + (p1.xa || 0)), v2: getPer90(p2, (p2.xg || 0) + (p2.xa || 0)), fmt: function (v) { return v.toFixed(2); } },
      { label: "Pass Acc %", v1: Number(p1.passAcc || 0), v2: Number(p2.passAcc || 0), fmt: function (v) { return v.toFixed(1) + "%"; } }
    ];

    var rowsHtml = metrics.map(function (m) {
      var sum = Math.max(0.01, m.v1 + m.v2);
      var w1 = Math.max(12, Math.min(88, (m.v1 / sum) * 100));
      var w2 = 100 - w1;
      var l1 = m.v1 > m.v2;
      var l2 = m.v2 > m.v1;
      return '<div class="v15-pc-row">' +
        '<div class="v15-cmp-meta">' +
          '<span class="num v15-cmp-val ' + (l1 ? 'is-lead' : '') + '">' + esc(m.fmt(m.v1)) + '</span>' +
          '<span class="v15-cmp-lbl">' + esc(m.label) + '</span>' +
          '<span class="num v15-cmp-val ' + (l2 ? 'is-lead' : '') + '">' + esc(m.fmt(m.v2)) + '</span>' +
        '</div>' +
        '<div class="v15-cmp-track">' +
          '<div class="v15-cmp-bar-h ' + (l1 ? 'is-lead' : '') + '" style="width:' + w1.toFixed(1) + '%"></div>' +
          '<div class="v15-cmp-bar-a ' + (l2 ? 'is-lead' : '') + '" style="width:' + w2.toFixed(1) + '%"></div>' +
        '</div>' +
      '</div>';
    }).join("");

    wrap.innerHTML =
      '<div class="v15-pc-card">' +
        '<div class="v15-pc-selectors">' +
          '<div class="v15-pc-pick">' +
            '<label class="form-label" for="v15-pc-p1">Player A</label>' +
            '<select id="v15-pc-p1" class="select-ctrl" style="width:100%;">' + opts(p1.id) + '</select>' +
            '<div class="v15-pc-sub">' + esc(c1.name) + ' · ' + esc(p1.pos) + ' · ' + Number(p1.apps || 0) + ' apps · ' + Number(p1.mins || 0) + ' mins</div>' +
          '</div>' +
          '<button type="button" class="btn btn-sm v15-pc-swap" id="v15-pc-swap" title="Swap players">⇄</button>' +
          '<div class="v15-pc-pick">' +
            '<label class="form-label" for="v15-pc-p2">Player B</label>' +
            '<select id="v15-pc-p2" class="select-ctrl" style="width:100%;">' + opts(p2.id) + '</select>' +
            '<div class="v15-pc-sub">' + esc(c2.name) + ' · ' + esc(p2.pos) + ' · ' + Number(p2.apps || 0) + ' apps · ' + Number(p2.mins || 0) + ' mins</div>' +
          '</div>' +
        '</div>' +
        '<div class="v15-pc-body">' + rowsHtml + '</div>' +
        '<div class="v15-pc-foot">Tip: tap <strong>+ Compare</strong> on any player card to slot them straight into this panel.</div>' +
      '</div>';

    var s1 = document.getElementById("v15-pc-p1");
    var s2 = document.getElementById("v15-pc-p2");
    var swap = document.getElementById("v15-pc-swap");
    if (s1) s1.addEventListener("change", function () { compareIds[0] = s1.value; renderPlayerCompare(wrap); });
    if (s2) s2.addEventListener("change", function () { compareIds[1] = s2.value; renderPlayerCompare(wrap); });
    if (swap) swap.addEventListener("click", function () { var t = compareIds[0]; compareIds[0] = compareIds[1]; compareIds[1] = t; renderPlayerCompare(wrap); });
  }

  function queuePlayerCompare(playerId) {
    if (!playerId) return;
    if (compareIds[0] === playerId || compareIds[1] === playerId) return;
    if (!compareIds[0]) compareIds[0] = playerId;
    else if (!compareIds[1]) compareIds[1] = playerId;
    else { compareIds[0] = compareIds[1]; compareIds[1] = playerId; }
  }

  /* Feature 5: Goal-Timing & Late-Drama Indicator (Match Inspector) */
  function buildTimingBadgeHTML(fx, pred) {
    if (!fx || !pred) return "";
    var h = safeClub(fx.home);
    var a = safeClub(fx.away);
    var avgPress = ((Number(h.press || 60) + Number(a.press || 60)) / 2);
    var totXG = Number(pred.lh || 1.3) + Number(pred.la || 1.1);
    var gap = Math.abs(Number(h.elo || 1500) - Number(a.elo || 1500));

    var label, cls, hint;
    if (totXG >= 3.05 && avgPress >= 68) {
      label = "Fast Start (Early Goals)";
      cls = "fast";
      hint = "High pressing tempo & " + totXG.toFixed(2) + " exp. goals favor early breakthroughs.";
    } else if (totXG <= 2.35 && avgPress < 66) {
      label = "Cautious First Half";
      cls = "cautious";
      hint = "Tight defensive blocks (" + totXG.toFixed(2) + " xG) typically open up after halftime.";
    } else if (gap <= 125 || totXG >= 2.7) {
      label = "Late Drama (70'+)";
      cls = "drama";
      hint = "Finely balanced matchup — decisive swings often arrive inside the final 20 minutes.";
    } else {
      label = "Steady Tempo";
      cls = "cautious";
      hint = "Even goal distribution expected across both halves.";
    }
    return '<span class="v15-timing-badge v15-tb-' + cls + '" title="' + esc(hint) + '">' + esc(label) + '</span>';
  }

  /* Feature 6: Saved Picks Tracker Summary (W-D-L, Hit Rate %, Avg Confidence) */
  function buildPicksSummaryHTML(picksArray) {
    var picks = Array.isArray(picksArray) ? picksArray : [];
    var wins = 0, losses = 0, pending = 0, confSum = 0, confCount = 0;

    var pastMap = {};
    ((FM && Array.isArray(FM.pastMatches)) ? FM.pastMatches : []).forEach(function (m) {
      pastMap[m.comp + "|" + m.home + "|" + m.away] = m;
    });

    picks.forEach(function (pk) {
      if (!pk) return;
      var c = Number(pk.conf || pk.confidence || 0);
      if (c > 0) { confSum += (c > 1 ? c : c * 100); confCount++; }

      var st = String(pk.status || "").toLowerCase();
      if (st === "won" || st === "win" || st === "exact") { wins++; return; }
      if (st === "lost" || st === "loss") { losses++; return; }

      // Try resolving against completed pastMatches
      var m = pastMap[pk.comp + "|" + pk.home + "|" + pk.away];
      if (m && typeof pk.uh === "number" && typeof pk.ua === "number") {
        var predRes = pk.uh > pk.ua ? 1 : (pk.uh < pk.ua ? -1 : 0);
        var actRes = m.hs > m.as ? 1 : (m.hs < m.as ? -1 : 0);
        if (predRes === actRes) wins++;
        else losses++;
      } else {
        pending++;
      }
    });

    var settled = wins + losses;
    var hitRate = settled > 0 ? Math.round((wins / settled) * 100) + "%" : "—";
    var avgConf = confCount > 0 ? Math.round(confSum / confCount) + "%" : "—";

    return '<div class="v15-picks-summary">' +
      '<div class="v15-ps-item"><span class="v15-ps-lbl">Record</span><strong class="num">' + wins + 'W – ' + pending + 'P – ' + losses + 'L</strong></div>' +
      '<div class="v15-ps-item"><span class="v15-ps-lbl">Hit Rate</span><strong class="num" style="color:' + (settled > 0 && (wins / settled) >= 0.55 ? 'var(--win)' : 'var(--text)') + ';">' + hitRate + '</strong></div>' +
      '<div class="v15-ps-item"><span class="v15-ps-lbl">Avg Conf</span><strong class="num">' + avgConf + '</strong></div>' +
      '<div class="v15-ps-item"><span class="v15-ps-lbl">Saved</span><strong class="num">' + picks.length + '</strong></div>' +
    '</div>';
  }

  window.PitchIQV15 = {
    renderTicker: renderTicker,
    buildMetricsBarsHTML: buildMetricsBarsHTML,
    buildFormMomentumHTML: buildFormMomentumHTML,
    matchesQuickFilter: matchesQuickFilter,
    renderPlayerCompare: renderPlayerCompare,
    queuePlayerCompare: queuePlayerCompare,
    buildTimingBadgeHTML: buildTimingBadgeHTML,
    buildPicksSummaryHTML: buildPicksSummaryHTML,
    parseLocalDate: parseLocalDate,
    getTodayStart: getTodayStart,
    buildPastKeySet: buildPastKeySet,
    isFixtureCompleted: isFixtureCompleted,
    fmtDayISO: fmtDayISO
  };
})();
