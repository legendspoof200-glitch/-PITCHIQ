/* PitchIQ Version 7 Feature Suite — Bracket Simulator, Justice Table, Tactical Matrix, Audit Log, Favorites/ICS, Awards/Best XI, Full Value Scanner, Pick Journal & PNG Share Cards */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var ENG = window.PitchIQEngine;

  var FAV_KEY = "pitchiq_favorites_v7";
  var JRN_KEY = "pitchiq_journal_v7";

  function loadJSON(k, fallback) {
    try { return JSON.parse(localStorage.getItem(k) || "null") || fallback; } catch (e) { return fallback; }
  }
  function saveJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  var favs = loadJSON(FAV_KEY, { clubs: [], players: [], pinnedClub: "" });
  if (!Array.isArray(favs.clubs)) favs.clubs = [];
  if (!Array.isArray(favs.players)) favs.players = [];

  var journal = loadJSON(JRN_KEY, []);
  if (!Array.isArray(journal)) journal = [];

  var bracketState = {
    picks: {},          // matchSlotId -> winning club code
    simOdds: null,      // code -> {sf, final, title}
    source: "current"   // "current" | "analytical"
  };

  var auditState = {
    open: false,
    filter: "ALL",      // ALL | exact | correct | upset | PL | LL | UCL
    search: ""
  };

  var matrixState = {
    xAxis: "attXG",
    yAxis: "defXG"
  };

  var scannerState = {
    comp: "PL",
    round: "NEXT",
    oddsMap: {}         // fixtureId -> {h, d, a}
  };

  var awardsState = {
    comp: "ALL"
  };

  var _countdownTimer = null;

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

  function getClubName(code) {
    return (DATA.clubs && DATA.clubs[code]) ? DATA.clubs[code].name : code;
  }

  /* ===================== FEATURE 4: FAVORITES, COUNTDOWN & .ICS EXPORT ===================== */
  function isClubFav(code) { return favs.clubs.indexOf(code) >= 0; }
  function isPlayerFav(id) { return favs.players.indexOf(id) >= 0; }

  function toggleFavClub(code) {
    var idx = favs.clubs.indexOf(code);
    if (idx >= 0) {
      favs.clubs.splice(idx, 1);
      if (favs.pinnedClub === code) favs.pinnedClub = favs.clubs[0] || "";
    } else {
      favs.clubs.push(code);
      if (!favs.pinnedClub) favs.pinnedClub = code;
    }
    saveJSON(FAV_KEY, favs);
    renderCountdownBanner();
    return isClubFav(code);
  }

  function pinClub(code) {
    if (favs.clubs.indexOf(code) < 0) favs.clubs.push(code);
    favs.pinnedClub = code;
    saveJSON(FAV_KEY, favs);
    renderCountdownBanner();
  }

  function toggleFavPlayer(id) {
    var idx = favs.players.indexOf(id);
    if (idx >= 0) favs.players.splice(idx, 1);
    else favs.players.push(id);
    saveJSON(FAV_KEY, favs);
    return isPlayerFav(id);
  }

  function findNextClubFixture(code) {
    if (!code) return null;
    var fxs = DATA.fixtures.filter(function (f) { return f.home === code || f.away === code; });
    if (!fxs.length) return null;
    fxs.sort(function (u, v) { return (u.date + u.timeIST).localeCompare(v.date + v.timeIST); });
    return fxs[0];
  }

  function getFixtureTimestampMs(fx) {
    var p = fx.date.split("-").map(Number);
    var t = (fx.timeIST || "01:30").split(":").map(Number);
    // timeIST is UTC+5:30 -> subtract 5.5h for UTC epoch
    return Date.UTC(p[0], p[1] - 1, p[2], t[0], t[1]) - (5.5 * 3600000);
  }

  function formatDuration(ms) {
    if (ms <= 0) return "Kickoff due / In progress";
    var totSec = Math.floor(ms / 1000);
    var d = Math.floor(totSec / 86400);
    var h = Math.floor((totSec % 86400) / 3600);
    var m = Math.floor((totSec % 3600) / 60);
    var s = totSec % 60;
    return (d > 0 ? d + "d " : "") + String(h).padStart(2, "0") + "h " + String(m).padStart(2, "0") + "m " + String(s).padStart(2, "0") + "s";
  }

  function renderCountdownBanner() {
    var el = document.getElementById("fav-countdown-banner");
    if (!el) return;
    if (_countdownTimer) { clearInterval(_countdownTimer); _countdownTimer = null; }

    var pin = favs.pinnedClub || favs.clubs[0] || "";
    if (!pin || !DATA.clubs[pin]) {
      el.innerHTML =
        '<div class="fav-banner fav-banner-empty">' +
          '<div><strong>Personalize PitchIQ:</strong> Star any club inside Matches or Club Hub to track its live kickoff countdown, filter your Favorites, and export fixtures to your calendar.</div>' +
          '<button class="mini-btn" id="fav-quick-open-clubs">Browse Clubs</button>' +
        '</div>';
      var b = document.getElementById("fav-quick-open-clubs");
      if (b) b.addEventListener("click", function () { if (window.PitchIQShared) window.PitchIQShared.setView("clubs"); });
      return;
    }

    var fx = findNextClubFixture(pin);
    var cl = DATA.clubs[pin];
    if (!fx) {
      el.innerHTML = '<div class="fav-banner"><span>' + shield(pin, 24) + ' <strong>' + esc(cl.name) + '</strong> — No remaining fixtures scheduled.</span></div>';
      return;
    }
    var opp = fx.home === pin ? fx.away : fx.home;
    var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral) });
    var winP = fx.home === pin ? pred.pHome : pred.pAway;
    var koMs = getFixtureTimestampMs(fx);

    el.innerHTML =
      '<div class="fav-banner">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          shield(pin, 30) +
          '<div>' +
            '<div style="font-size:10.5px;text-transform:uppercase;color:var(--win);font-weight:800;letter-spacing:0.4px;">&#9733; Pinned Club Next Match &bull; ' + esc(ENG.formatRoundLabel(fx.comp, fx.round)) + '</div>' +
            '<div style="font-weight:700;font-size:13.5px;">' + esc(getClubName(fx.home)) + ' versus ' + esc(getClubName(fx.away)) + ' <span style="color:var(--text-muted);font-weight:500;font-size:12px;">(' + esc(fx.date) + ' &bull; ' + esc(fx.timeIST) + ' IST &bull; ' + pct(winP, 0) + ' win chance)</span></div>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<div class="countdown-pill" id="fav-cd-clock">' + formatDuration(koMs - Date.now()) + '</div>' +
          '<button class="mini-btn" id="fav-cd-ics">Add to Calendar (.ics)</button>' +
          '<button class="mini-btn" id="fav-cd-jump">Inspect</button>' +
        '</div>' +
      '</div>';

    var clk = document.getElementById("fav-cd-clock");
    _countdownTimer = setInterval(function () {
      if (clk) clk.textContent = formatDuration(koMs - Date.now());
    }, 1000);

    var icsBtn = document.getElementById("fav-cd-ics");
    if (icsBtn) icsBtn.addEventListener("click", function () { downloadFixtureICS(fx); });
    var jmpBtn = document.getElementById("fav-cd-jump");
    if (jmpBtn) jmpBtn.addEventListener("click", function () {
      if (window.PitchIQShared && window.PitchIQShared.selectFixture) window.PitchIQShared.selectFixture(fx.id);
    });
  }

  function toICSDateUTC(ms) {
    var d = new Date(ms);
    return d.getUTCFullYear() +
      String(d.getUTCMonth() + 1).padStart(2, "0") +
      String(d.getUTCDate()).padStart(2, "0") + "T" +
      String(d.getUTCHours()).padStart(2, "0") +
      String(d.getUTCMinutes()).padStart(2, "0") + "00Z";
  }

  function sanitizeICS(str) {
    return String(str || "").replace(/[,;\\]/g, " ").replace(/\n/g, " ");
  }

  function buildICSFile(eventsList, calName) {
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//PitchIQ//Match Calendar//EN",
      "X-WR-CALNAME:" + sanitizeICS(calName)
    ];
    eventsList.forEach(function (fx) {
      var startMs = getFixtureTimestampMs(fx);
      var endMs = startMs + 2 * 3600000;
      var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral) });
      var desc = "PitchIQ Forecast: " + getClubName(fx.home) + " " + pct(pred.pHome, 0) + " | Draw " + pct(pred.pDraw, 0) + " | " + getClubName(fx.away) + " " + pct(pred.pAway, 0) + " (Top Score " + pred.topScore.label + ")";
      lines.push("BEGIN:VEVENT");
      lines.push("UID:" + fx.id + "@pitchiq.local");
      lines.push("DTSTAMP:" + toICSDateUTC(Date.now()));
      lines.push("DTSTART:" + toICSDateUTC(startMs));
      lines.push("DTEND:" + toICSDateUTC(endMs));
      lines.push("SUMMARY:" + sanitizeICS(getClubName(fx.home) + " vs " + getClubName(fx.away) + " (" + fx.comp + " " + ENG.formatRoundLabel(fx.comp, fx.round) + ")"));
      lines.push("LOCATION:" + sanitizeICS(fx.venue || ""));
      lines.push("DESCRIPTION:" + sanitizeICS(desc));
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function downloadFixtureICS(fx) {
    if (!fx) return;
    var ics = buildICSFile([fx], "PitchIQ Match");
    triggerDownload(new Blob([ics], { type: "text/calendar;charset=utf-8" }), fx.id + ".ics");
  }

  function downloadClubRunInICS(code) {
    var fxs = DATA.fixtures.filter(function (f) { return f.home === code || f.away === code; });
    if (!fxs.length) return;
    var ics = buildICSFile(fxs, getClubName(code) + " Remaining Fixtures");
    triggerDownload(new Blob([ics], { type: "text/calendar;charset=utf-8" }), "pitchiq-" + code.toLowerCase() + "-run-in.ics");
  }

  /* ===================== FEATURE 1: CHAMPIONS LEAGUE KNOCKOUT BRACKET ===================== */
  function getUCLSeededOrder(source) {
    if (source === "analytical") {
      return ENG.computeAnalyticalTable("UCL", {}).map(function (r) { return r.code; });
    }
    return (DATA.standings.UCL || []).slice().sort(function (u, v) {
      return (v.pts - u.pts) || ((v.gf - v.ga) - (u.gf - u.ga)) || (v.gf - u.gf);
    }).map(function (r) { return r.code; });
  }

  function buildUCLBracketSlots(seeds) {
    // Real UEFA seeded Knockout Play-off pairings (9-24 through 16-17)
    var koPairs = [
      ["po1", seeds[8], seeds[23]],  ["po2", seeds[15], seeds[16]],
      ["po3", seeds[11], seeds[20]], ["po4", seeds[12], seeds[19]],
      ["po5", seeds[10], seeds[21]], ["po6", seeds[13], seeds[18]],
      ["po7", seeds[9], seeds[22]],  ["po8", seeds[14], seeds[17]]
    ];
    // Lock in real drawn UEFA Round 9 or Round 10 fixtures if present from live sync
    var realPO = DATA.fixtures.filter(function (f) { return f.comp === "UCL" && Number(f.round) === 9 && Number(f.leg || 1) === 1; });
    if (realPO.length >= 4) {
      for (var i = 0; i < Math.min(8, realPO.length); i++) {
        koPairs[i] = ["po" + (i + 1), realPO[i].home, realPO[i].away, true];
      }
    }

    function pickTieWinner(slotId, a, b, neutral) {
      if (!a || !b) return a || b || null;
      if (bracketState.picks[slotId] && (bracketState.picks[slotId] === a || bracketState.picks[slotId] === b)) {
        return bracketState.picks[slotId];
      }
      var pr = ENG.predictMatch(a, b, { comp: "UCL", round: 10, knockout: true, neutral: Boolean(neutral) });
      return pr.toAdvance.home >= 0.5 ? a : b;
    }

    var poWinners = koPairs.map(function (p) { return pickTieWinner(p[0], p[1], p[2], false); });
    // Top 8 seeds get Byes into Round of 16
    var r16Pairs = [
      ["r16-1", seeds[0], poWinners[1]], ["r16-2", seeds[7], poWinners[0]],
      ["r16-3", seeds[3], poWinners[3]], ["r16-4", seeds[4], poWinners[2]],
      ["r16-5", seeds[1], poWinners[5]], ["r16-6", seeds[6], poWinners[4]],
      ["r16-7", seeds[2], poWinners[7]], ["r16-8", seeds[5], poWinners[6]]
    ];
    var r16Winners = r16Pairs.map(function (p) { return pickTieWinner(p[0], p[1], p[2], false); });

    var qfPairs = [
      ["qf1", r16Winners[0], r16Winners[1]], ["qf2", r16Winners[2], r16Winners[3]],
      ["qf3", r16Winners[4], r16Winners[5]], ["qf4", r16Winners[6], r16Winners[7]]
    ];
    var qfWinners = qfPairs.map(function (p) { return pickTieWinner(p[0], p[1], p[2], false); });

    var sfPairs = [
      ["sf1", qfWinners[0], qfWinners[1]],
      ["sf2", qfWinners[2], qfWinners[3]]
    ];
    var sfWinners = sfPairs.map(function (p) { return pickTieWinner(p[0], p[1], p[2], false); });

    var finPair = [["final", sfWinners[0], sfWinners[1], true]];
    var champion = pickTieWinner("final", sfWinners[0], sfWinners[1], true);

    return { koPairs: koPairs, r16Pairs: r16Pairs, qfPairs: qfPairs, sfPairs: sfPairs, finPair: finPair, champion: champion, usedRealPO: realPO.length >= 4 };
  }

  function simulateUCLTrophyOdds(seeds, runs) {
    var b = buildUCLBracketSlots(seeds);
    var tallies = {};
    seeds.slice(0, 24).forEach(function (c) { tallies[c] = { sf: 0, fin: 0, win: 0 }; });

    function simTie(a, b, neutral) {
      var pr = ENG.predictMatch(a, b, { comp: "UCL", round: neutral ? 13 : 10, knockout: true, neutral: neutral });
      var adv = pr.toAdvance ? pr.toAdvance.home : pr.pHome;
      return Math.random() < adv ? a : b;
    }

    for (var s = 0; s < runs; s++) {
      var poW = b.koPairs.map(function (p) { return simTie(p[1], p[2], false); });
      var r16W = [
        simTie(seeds[0], poW[1], false), simTie(seeds[7], poW[0], false),
        simTie(seeds[3], poW[3], false), simTie(seeds[4], poW[2], false),
        simTie(seeds[1], poW[5], false), simTie(seeds[6], poW[4], false),
        simTie(seeds[2], poW[7], false), simTie(seeds[5], poW[6], false)
      ];
      var qfW = [
        simTie(r16W[0], r16W[1], false), simTie(r16W[2], r16W[3], false),
        simTie(r16W[4], r16W[5], false), simTie(r16W[6], r16W[7], false)
      ];
      qfW.forEach(function (c) { if (tallies[c]) tallies[c].sf++; });
      var sfW = [simTie(qfW[0], qfW[1], false), simTie(qfW[2], qfW[3], false)];
      sfW.forEach(function (c) { if (tallies[c]) tallies[c].fin++; });
      var champ = simTie(sfW[0], sfW[1], true);
      if (tallies[champ]) tallies[champ].win++;
    }

    var out = Object.keys(tallies).map(function (c) {
      return { code: c, sfPct: (tallies[c].sf / runs) * 100, finPct: (tallies[c].fin / runs) * 100, winPct: (tallies[c].win / runs) * 100 };
    });
    out.sort(function (u, v) { return (v.winPct - u.winPct) || (v.finPct - u.finPct); });
    bracketState.simOdds = out;
    return out;
  }

  function renderUCLBracket(chartEl, tblEl) {
    var seeds = getUCLSeededOrder(bracketState.source);
    var br = buildUCLBracketSlots(seeds);

    function tieHTML(pair, roundLabel, isNeutral) {
      var sid = pair[0], a = pair[1], b = pair[2];
      var pr = ENG.predictMatch(a, b, { comp: "UCL", round: isNeutral ? 13 : 10, knockout: true, neutral: isNeutral });
      var chosen = bracketState.picks[sid] || (pr.toAdvance.home >= 0.5 ? a : b);
      return '<div class="bk-tie">' +
        '<div class="bk-tie-hdr"><span>' + esc(roundLabel) + '</span>' + (pair[3] ? '<span class="tag tag-override">Live Draw</span>' : '') + '</div>' +
        '<button class="bk-team' + (chosen === a ? ' win' : '') + '" data-bk-slot="' + sid + '" data-bk-team="' + a + '">' +
          '<span style="display:flex;align-items:center;gap:5px;">' + shield(a, 18) + esc(DATA.clubs[a].short) + '</span>' +
          '<strong>' + pct(pr.toAdvance.home, 0) + '</strong>' +
        '</button>' +
        '<button class="bk-team' + (chosen === b ? ' win' : '') + '" data-bk-slot="' + sid + '" data-bk-team="' + b + '">' +
          '<span style="display:flex;align-items:center;gap:5px;">' + shield(b, 18) + esc(DATA.clubs[b].short) + '</span>' +
          '<strong>' + pct(pr.toAdvance.away, 0) + '</strong>' +
        '</button>' +
      '</div>';
    }

    chartEl.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
        '<div><strong>Interactive UEFA Champions League Knockout Bracket</strong><div style="font-size:11.5px;color:var(--text-muted);">Click any club to advance it to the next round &bull; ' + (br.usedRealPO ? 'Locked to real synced draw' : 'Projected from ' + (bracketState.source === 'analytical' ? 'projected final' : 'current') + ' League Phase seeds') + '</div></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
          '<select id="bk-seed-src" class="ctrl-select"><option value="current"' + (bracketState.source === 'current' ? ' selected' : '') + '>Seed: Current Table</option><option value="analytical"' + (bracketState.source === 'analytical' ? ' selected' : '') + '>Seed: Projected Final</option></select>' +
          '<button id="bk-sim-btn" class="btn-primary">Simulate Trophy Odds (500x)</button>' +
          '<button id="bk-reset-btn" class="btn-ghost">Reset Picks</button>' +
        '</div>' +
      '</div>' +
      '<div class="bk-champ-banner">' +
        shield(br.champion, 36) +
        '<div><div style="font-size:10.5px;text-transform:uppercase;color:var(--draw);font-weight:800;">Projected Champion (Madrid Final — 5 June 2027)</div><div style="font-size:17px;font-weight:800;">' + esc(getClubName(br.champion)) + '</div></div>' +
      '</div>';

    var oddsHtml = "";
    if (bracketState.simOdds) {
      oddsHtml = '<div style="margin-top:16px;"><div style="font-size:12.5px;font-weight:700;margin-bottom:8px;">Monte Carlo Trophy &amp; Final Probabilities (500 Bracket Runs)</div>' +
        '<table class="data-table"><thead><tr><th>#</th><th>Club</th><th class="num">Reach Semi-finals %</th><th class="num">Reach Final %</th><th class="num">Win Trophy %</th></tr></thead><tbody>' +
        bracketState.simOdds.slice(0, 12).map(function (r, idx) {
          return '<tr><td>' + (idx + 1) + '</td><td><span style="display:inline-flex;align-items:center;gap:6px;">' + shield(r.code, 20) + '<strong>' + esc(getClubName(r.code)) + '</strong></span></td>' +
            '<td class="num">' + r.sfPct.toFixed(1) + '%</td><td class="num" style="color:var(--accent);">' + r.finPct.toFixed(1) + '%</td>' +
            '<td class="num" style="color:var(--win);font-weight:800;">' + r.winPct.toFixed(1) + '%</td></tr>';
        }).join("") + '</tbody></table></div>';
    }

    tblEl.innerHTML =
      '<div class="bk-grid">' +
        '<div class="bk-col"><div class="bk-col-title">Knockout Play-offs (9–24)</div>' + br.koPairs.map(function (p, i) { return tieHTML(p, "Play-off " + (i + 1), false); }).join("") + '</div>' +
        '<div class="bk-col"><div class="bk-col-title">Round of 16</div>' + br.r16Pairs.map(function (p, i) { return tieHTML(p, "Tie " + (i + 1), false); }).join("") + '</div>' +
        '<div class="bk-col"><div class="bk-col-title">Quarter-finals</div>' + br.qfPairs.map(function (p, i) { return tieHTML(p, "QF " + (i + 1), false); }).join("") + '</div>' +
        '<div class="bk-col"><div class="bk-col-title">Semi-finals</div>' + br.sfPairs.map(function (p, i) { return tieHTML(p, "SF " + (i + 1), false); }).join("") + '</div>' +
        '<div class="bk-col"><div class="bk-col-title">Final (Madrid)</div>' + tieHTML(br.finPair[0], "Neutral Final", true) + '</div>' +
      '</div>' + oddsHtml;

    tblEl.querySelectorAll("[data-bk-slot]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        bracketState.picks[btn.getAttribute("data-bk-slot")] = btn.getAttribute("data-bk-team");
        renderUCLBracket(chartEl, tblEl);
      });
    });
    var srcSel = document.getElementById("bk-seed-src");
    if (srcSel) srcSel.addEventListener("change", function (e) { bracketState.source = e.target.value; bracketState.picks = {}; bracketState.simOdds = null; renderUCLBracket(chartEl, tblEl); });
    var simB = document.getElementById("bk-sim-btn");
    if (simB) simB.addEventListener("click", function () { simulateUCLTrophyOdds(seeds, 500); renderUCLBracket(chartEl, tblEl); });
    var rstB = document.getElementById("bk-reset-btn");
    if (rstB) rstB.addEventListener("click", function () { bracketState.picks = {}; bracketState.simOdds = null; renderUCLBracket(chartEl, tblEl); });
  }

  /* ===================== FEATURE 2: JUSTICE TABLE (xPTS) & 66-CLUB TACTICAL MATRIX ===================== */
  function renderJusticeTable(comp, chartEl, tblEl) {
    var rows = ENG.computeExpectedJusticeTable(comp);
    if (!rows.length) {
      chartEl.innerHTML = '<div style="color:var(--text-muted);">No analyzed past matches found for this competition yet.</div>';
      tblEl.innerHTML = ""; return;
    }
    var luckiest = rows.slice().sort(function (u, v) { return v.delta - u.delta; })[0];
    var unluckiest = rows.slice().sort(function (u, v) { return u.delta - v.delta; })[0];

    chartEl.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">' +
        '<div><strong>Expected Points Justice Table (Sample: Analyzed 2026–27 Matches)</strong><div style="font-size:11.5px;color:var(--text-muted);">Compares actual points earned versus Expected Goals Poisson expected points (positive = overperforming / clinical or fortunate; negative = unlucky / due positive regression).</div></div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
          '<div class="stat-box" style="gap:10px;"><span>Top Overperformer</span><strong style="color:var(--draw);">' + esc(getClubName(luckiest.code)) + ' (+' + luckiest.delta.toFixed(1) + ')</strong></div>' +
          '<div class="stat-box" style="gap:10px;"><span>Most Unlucky</span><strong style="color:var(--win);">' + esc(getClubName(unluckiest.code)) + ' (' + unluckiest.delta.toFixed(1) + ')</strong></div>' +
        '</div>' +
      '</div>';

    tblEl.innerHTML = '<table class="data-table"><thead><tr><th>xRank</th><th>Club</th><th class="num">Sample</th><th class="num">Actual Pts</th><th class="num">Expected Pts</th><th class="num">Delta (Pts - xPTS)</th><th class="num">xG For</th><th class="num">xG Against</th><th class="num">xGD</th></tr></thead><tbody>' +
      rows.map(function (r, idx) {
        var col = r.delta >= 1.2 ? "var(--draw)" : (r.delta <= -1.2 ? "var(--win)" : "var(--text-muted)");
        var badge = r.delta >= 1.5 ? " <span class='tag tag-prov'>Hot / Lucky</span>" : (r.delta <= -1.5 ? " <span class='tag tag-override'>Unlucky</span>" : "");
        return '<tr><td>' + (idx + 1) + '</td><td><span style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;" data-jump-club="' + r.code + '">' + shield(r.code, 20) + '<strong>' + esc(getClubName(r.code)) + '</strong></span>' + badge + '</td>' +
          '<td class="num">' + r.p + '</td><td class="num"><strong>' + r.pts + '</strong></td><td class="num">' + r.xPts.toFixed(2) + '</td>' +
          '<td class="num" style="color:' + col + ';font-weight:800;">' + (r.delta >= 0 ? "+" : "") + r.delta.toFixed(2) + '</td>' +
          '<td class="num">' + r.xg.toFixed(2) + '</td><td class="num">' + r.xga.toFixed(2) + '</td>' +
          '<td class="num">' + (r.xGd >= 0 ? "+" : "") + r.xGd.toFixed(2) + '</td></tr>';
      }).join("") + '</tbody></table>';

    tblEl.querySelectorAll("[data-jump-club]").forEach(function (el) {
      el.addEventListener("click", function () { if (window.PitchIQShared) window.PitchIQShared.openClub(el.getAttribute("data-jump-club")); });
    });
  }

  function renderTacticalMatrix(selectedCode) {
    var wrap = document.getElementById("club-tactical-matrix");
    if (!wrap) return;
    var axesLabels = {
      attXG: "Attack Expected Goals (per game)",
      defXG: "Defense Expected Goals Against (lower = better)",
      poss: "Average Ball Possession (%)",
      press: "High Pressing Intensity",
      elo: "Elo Strength Rating",
      finishing: "Finishing Score"
    };
    var xKey = matrixState.xAxis, yKey = matrixState.yAxis;
    var allClubs = Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; });
    var xs = allClubs.map(function (c) { return Number(c[xKey] || 0); });
    var ys = allClubs.map(function (c) { return Number(c[yKey] || 0); });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    var minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var spanX = Math.max(0.1, maxX - minX), spanY = Math.max(0.1, maxY - minY);
    var W = 680, H = 310, pad = 46;

    var dots = allClubs.map(function (cl) {
      var xv = Number(cl[xKey] || 0), yv = Number(cl[yKey] || 0);
      var px = pad + ((xv - minX) / spanX) * (W - pad * 2);
      var invertY = (yKey === "defXG");
      var py = invertY
        ? pad + ((yv - minY) / spanY) * (H - pad * 2)
        : (H - pad) - ((yv - minY) / spanY) * (H - pad * 2);
      var isSel = cl.code === selectedCode;
      var col = cl.league === "PL" ? "#8b5cf6" : (cl.league === "LL" ? "#f59e0b" : "#3b82f6");
      return '<g style="cursor:pointer;" data-mx-club="' + cl.code + '">' +
        '<title>' + esc(cl.name) + ' (' + cl.league + '): ' + xv.toFixed(2) + ' / ' + yv.toFixed(2) + '</title>' +
        '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (isSel ? 9 : 5.5) + '" fill="' + col + '" stroke="' + (isSel ? '#10b981' : '#ffffff') + '" stroke-width="' + (isSel ? 3 : 1.1) + '" opacity="' + (isSel ? 1 : 0.85) + '"/>' +
        (isSel || cl.elo >= 1840 ? '<text x="' + px.toFixed(1) + '" y="' + (py - (isSel ? 12 : 8)).toFixed(1) + '" text-anchor="middle" font-size="' + (isSel ? 11 : 9) + '" font-weight="' + (isSel ? 800 : 600) + '" fill="var(--text)">' + esc(cl.code) + '</text>' : '') +
      '</g>';
    }).join("");

    var optHTML = function (selKey) {
      return Object.keys(axesLabels).map(function (k) {
        return '<option value="' + k + '"' + (k === selKey ? ' selected' : '') + '>' + esc(axesLabels[k]) + '</option>';
      }).join("");
    };

    wrap.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
        '<span style="font-size:12px;color:var(--text-muted);">66-Club comparison matrix &bull; Click any dot to open that club</span>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<select id="mx-x-sel" class="ctrl-select">' + optHTML(xKey) + '</select>' +
          '<select id="mx-y-sel" class="ctrl-select">' + optHTML(yKey) + '</select>' +
        '</div>' +
      '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;background:var(--bg-input);border-radius:10px;border:1px solid var(--border);">' +
        '<line x1="' + (W / 2) + '" y1="' + pad + '" x2="' + (W / 2) + '" y2="' + (H - pad) + '" stroke="var(--border)" stroke-dasharray="4 4"/>' +
        '<line x1="' + pad + '" y1="' + (H / 2) + '" x2="' + (W - pad) + '" y2="' + (H / 2) + '" stroke="var(--border)" stroke-dasharray="4 4"/>' +
        '<text x="' + (W / 2) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11" fill="var(--text-muted)" font-weight="700">' + esc(axesLabels[xKey]) + '</text>' +
        '<text x="16" y="' + (H / 2) + '" text-anchor="middle" font-size="11" fill="var(--text-muted)" font-weight="700" transform="rotate(-90 16 ' + (H / 2) + ')">' + esc(axesLabels[yKey]) + '</text>' +
        dots +
      '</svg>' +
      '<div style="display:flex;gap:16px;justify-content:center;font-size:11px;color:var(--text-muted);margin-top:8px;">' +
        '<span><span style="color:#8b5cf6;">&#9679;</span> Premier League</span>' +
        '<span><span style="color:#f59e0b;">&#9679;</span> La Liga</span>' +
        '<span><span style="color:#3b82f6;">&#9679;</span> Champions League</span>' +
        '<span><span style="color:#10b981;">&#9675;</span> Selected Club</span>' +
      '</div>';

    wrap.querySelectorAll("[data-mx-club]").forEach(function (g) {
      g.addEventListener("click", function () { if (window.PitchIQShared) window.PitchIQShared.openClub(g.getAttribute("data-mx-club")); });
    });
    document.getElementById("mx-x-sel").addEventListener("change", function (e) { matrixState.xAxis = e.target.value; renderTacticalMatrix(selectedCode); });
    document.getElementById("mx-y-sel").addEventListener("change", function (e) { matrixState.yAxis = e.target.value; renderTacticalMatrix(selectedCode); });
  }

  /* ===================== FEATURE 3: AUDIT LOG + MODEL COMPARISON + AUTO-TUNE ===================== */
  function renderAuditPanel(container, bt) {
    if (!container || !bt) return;
    var cmp = bt.comparison || {};
    var v1 = cmp.v1, v2 = cmp.v2, v3 = cmp.v3 || bt;
    var tp = bt.params || ENG.getTunedParams();

    var rows = (bt.auditRows || []).filter(function (r) {
      if (auditState.filter === "exact" && !r.isExact) return false;
      if (auditState.filter === "correct" && !r.hit1x2) return false;
      if (auditState.filter === "upset" && r.hit1x2) return false;
      if (["PL", "LL", "UCL"].indexOf(auditState.filter) >= 0 && r.comp !== auditState.filter) return false;
      if (auditState.search.trim()) {
        var q = auditState.search.trim().toLowerCase();
        var s = (getClubName(r.home) + " " + getClubName(r.away) + " " + r.home + " " + r.away).toLowerCase();
        if (s.indexOf(q) < 0) return false;
      }
      return true;
    });

    var compSplitHtml = ["PL", "LL", "UCL"].map(function (c) {
      var s = bt.byComp[c];
      if (!s || !s.n) return "";
      return '<div class="bt-tile"><span>' + c + ' Split (' + s.n + ')</span><strong>' + ((s.hit / s.n) * 100).toFixed(1) + '%</strong><small>Brier ' + (s.brier / s.n).toFixed(3) + '</small></div>';
    }).join("");

    var bodyHtml = "";
    if (auditState.open) {
      bodyHtml =
        '<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">' +
          '<div class="two-col" style="margin-bottom:12px;">' +
            '<div class="card" style="padding:12px;background:var(--bg-elev);">' +
              '<div style="font-size:12px;font-weight:700;margin-bottom:6px;">Model Evolution Benchmark (Walk-Forward)</div>' +
              '<table class="data-table"><thead><tr><th>Model</th><th class="num">Hit %</th><th class="num">Brier</th><th class="num">Log Loss</th></tr></thead><tbody>' +
                (v1 ? '<tr><td>Baseline v1 (Static)</td><td class="num">' + v1.hitRate1x2.toFixed(1) + '%</td><td class="num">' + v1.brierScore.toFixed(3) + '</td><td class="num">' + v1.logLoss.toFixed(3) + '</td></tr>' : '') +
                (v2 ? '<tr><td>Adaptive v2 (DC Only)</td><td class="num">' + v2.hitRate1x2.toFixed(1) + '%</td><td class="num">' + v2.brierScore.toFixed(3) + '</td><td class="num">' + v2.logLoss.toFixed(3) + '</td></tr>' : '') +
                '<tr style="background:var(--win-soft);"><td><strong>Ensemble v3 (Active)</strong></td><td class="num"><strong>' + v3.hitRate1x2.toFixed(1) + '%</strong></td><td class="num"><strong style="color:var(--win);">' + v3.brierScore.toFixed(3) + '</strong></td><td class="num"><strong style="color:var(--win);">' + v3.logLoss.toFixed(3) + '</strong></td></tr>' +
              '</tbody></table>' +
              '<div style="font-size:10.5px;color:var(--text-dim);margin-top:6px;">Active params: Elo Blend ' + Math.round(tp.blendElo * 100) + '% &bull; Temp ' + tp.temp.toFixed(2) + ' &bull; Home Scale ' + tp.homeScale.toFixed(2) + ' &bull; Shrinkage ' + tp.priorW.toFixed(0) + 'g</div>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;align-content:start;">' + compSplitHtml + '</div>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
            '<div class="pill-row">' +
              [["ALL", "All (" + bt.auditRows.length + ")"], ["exact", "Exact Score (" + bt.exactHits + ")"], ["correct", "Correct Result"], ["upset", "Missed / Upset"], ["PL", "PL"], ["LL", "LL"], ["UCL", "UCL"]].map(function (it) {
                return '<button class="pill' + (auditState.filter === it[0] ? ' active' : '') + '" data-audit-f="' + it[0] + '">' + it[1] + '</button>';
              }).join("") +
            '</div>' +
            '<input id="audit-search-inp" class="input" style="max-width:220px;" type="search" placeholder="Filter club..." value="' + esc(auditState.search) + '">' +
          '</div>' +
          '<div class="table-wrap" style="max-height:310px;overflow-y:auto;"><table class="data-table"><thead><tr><th>Date</th><th>Match</th><th class="num">Actual</th><th class="num">Pred</th><th class="num">Model xG</th><th class="num">Confidence</th><th>Verdict</th></tr></thead><tbody>' +
          rows.map(function (r) {
            var vb = r.isExact ? '<span class="tag tag-override">Exact Hit</span>' : (r.hit1x2 ? '<span class="tag tag-ucl">Correct 1X2</span>' : '<span class="tag tag-neutral">Upset Miss</span>');
            return '<tr style="cursor:pointer;" data-audit-open="' + esc(r.id) + '">' +
              '<td>' + esc(r.date) + '</td>' +
              '<td><strong>' + esc(r.home) + ' vs ' + esc(r.away) + '</strong> <span style="font-size:10px;color:var(--text-dim);">' + r.comp + '</span></td>' +
              '<td class="num"><strong>' + r.hs + '-' + r.as + '</strong></td>' +
              '<td class="num">' + esc(r.predScore) + '</td>' +
              '<td class="num">' + r.lh.toFixed(2) + '-' + r.la.toFixed(2) + '</td>' +
              '<td class="num">' + pct(r.confidence, 0) + '</td>' +
              '<td>' + vb + '</td></tr>';
          }).join("") + '</tbody></table></div>' +
        '</div>';
    }

    var calRows = bt.buckets.map(function (b) {
      return '<div><span>' + esc(b.label) + ' (' + b.n + ' games)</span><strong>' + (b.n ? (((b.hits / b.n) * 100).toFixed(0) + '% actual versus ' + ((b.sumP / b.n) * 100).toFixed(0) + '% average') : '—') + '</strong></div>';
    }).join("");

    container.innerHTML =
      '<div class="card" style="margin-bottom:14px;">' +
        '<div class="card-title" style="flex-wrap:wrap;margin-bottom:8px;">' +
          '<span>Intelligence Engine v3 — Self-Calibrating Ensemble &amp; Backtest</span>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
            '<span class="tag tag-override">' + bt.totalMatches + ' Matches Audited</span>' +
            '<button id="btn-retune-ai" class="mini-btn" title="Auto-tune ensemble weights on all completed matches">Re-Tune Engine</button>' +
            '<button id="btn-toggle-audit" class="mini-btn">' + (auditState.open ? 'Hide Audit Log' : 'Open Audit Log') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="bt-grid">' +
          '<div class="bt-tile"><span>1X2 Winner Accuracy</span><strong style="color:var(--win);">' + bt.hitRate1x2.toFixed(1) + '%</strong><small>' + bt.exactHits + ' exact scoreline hits</small></div>' +
          '<div class="bt-tile"><span>Brier Score</span><strong style="color:var(--accent);">' + bt.brierScore.toFixed(3) + '</strong><small>Lower is sharper (random 0.667)</small></div>' +
          '<div class="bt-tile"><span>Log Loss</span><strong>' + bt.logLoss.toFixed(3) + '</strong><small>Best probability calibration</small></div>' +
          '<div class="bt-tile"><span>Over / Under 2.5</span><strong>' + bt.hitRateO25.toFixed(1) + '%</strong></div>' +
          '<div class="bt-tile"><span>Both Score</span><strong>' + bt.hitRateBTTS.toFixed(1) + '%</strong></div>' +
        '</div>' +
        '<div class="bt-cal-strip">' + calRows + '</div>' +
        bodyHtml +
      '</div>';

    document.getElementById("btn-toggle-audit").addEventListener("click", function () {
      auditState.open = !auditState.open;
      renderAuditPanel(container, bt);
    });
    document.getElementById("btn-retune-ai").addEventListener("click", function () {
      var res = ENG.optimizeEnsemble();
      renderAuditPanel(container, res.backtest);
      if (window.PitchIQShared) window.PitchIQShared.setView("matches", false);
    });
    container.querySelectorAll("[data-audit-f]").forEach(function (b) {
      b.addEventListener("click", function () { auditState.filter = b.getAttribute("data-audit-f"); renderAuditPanel(container, bt); });
    });
    var as = document.getElementById("audit-search-inp");
    if (as) as.addEventListener("input", function (e) { auditState.search = e.target.value; renderAuditPanel(container, bt); });
    container.querySelectorAll("[data-audit-open]").forEach(function (tr) {
      tr.addEventListener("click", function () { if (window.PitchIQFotMob) window.PitchIQFotMob.openMatch(tr.getAttribute("data-audit-open")); });
    });
  }

  /* ===================== FEATURE 5: AWARDS PODIUMS & AUTO-PICKED BEST XI ===================== */
  function renderPlayerAwardsAndXI(wrap) {
    var fm = window.PITCHIQ_FOTMOB_DATA;
    if (!wrap || !fm || !Array.isArray(fm.players)) return;
    var pool = fm.players.filter(function (p) { return awardsState.comp === "ALL" || (p.comps && p.comps.indexOf(awardsState.comp) >= 0); });
    if (!pool.length) { wrap.innerHTML = '<div class="card">No players profiled for this competition.</div>'; return; }

    var byGoals = pool.slice().sort(function (u, v) { return (v.goals - u.goals) || (v.rating - u.rating); });
    var byAst = pool.slice().sort(function (u, v) { return (v.assists - u.assists) || (v.rating - u.rating); });
    var byRate = pool.slice().sort(function (u, v) { return v.rating - u.rating; });
    var gks = pool.filter(function (p) { return p.pos === "GK"; }).sort(function (u, v) {
      var csu = (u.gkStats && u.gkStats.cleanSheets) || 0;
      var csv = (v.gkStats && v.gkStats.cleanSheets) || 0;
      return (csv - csu) || (v.rating - u.rating);
    });

    function podium(title, list, valFn, accent) {
      return '<div class="award-card" style="border-top:3px solid ' + accent + ';">' +
        '<div class="award-title">' + esc(title) + '</div>' +
        list.slice(0, 3).map(function (p, i) {
          return '<div class="award-row" data-aw-pl="' + esc(p.id) + '">' +
            '<span class="award-rank">#' + (i + 1) + '</span>' +
            shield(p.club, 20) +
            '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><strong>' + esc(p.name) + '</strong></span>' +
            '<strong style="color:' + accent + ';">' + esc(valFn(p)) + '</strong>' +
          '</div>';
        }).join("") +
      '</div>';
    }

    // Build 4-3-3 Best XI (fallback gracefully if league has fewer defenders profiled)
    var used = {};
    function pickBest(pos, count) {
      var res = pool.filter(function (p) { return p.pos === pos && !used[p.id]; }).sort(function (u, v) { return v.rating - u.rating; }).slice(0, count);
      res.forEach(function (p) { used[p.id] = true; });
      if (res.length < count) {
        var extra = pool.filter(function (p) { return !used[p.id]; }).sort(function (u, v) { return v.rating - u.rating; }).slice(0, count - res.length);
        extra.forEach(function (p) { used[p.id] = true; res.push(p); });
      }
      return res;
    }

    var xiGK = pickBest("GK", 1);
    var xiDEF = pickBest("DEF", 4);
    var xiMID = pickBest("MID", 3);
    var xiFW = pickBest("FW", 3);

    var slots = [];
    if (xiGK[0]) slots.push({ p: xiGK[0], x: 50, y: 88 });
    [16, 38, 62, 84].forEach(function (x, i) { if (xiDEF[i]) slots.push({ p: xiDEF[i], x: x, y: 66 }); });
    [24, 50, 76].forEach(function (x, i) { if (xiMID[i]) slots.push({ p: xiMID[i], x: x, y: 42 }); });
    [22, 50, 78].forEach(function (x, i) { if (xiFW[i]) slots.push({ p: xiFW[i], x: x, y: 18 }); });

    var nodes = slots.map(function (s) {
      var p = s.p;
      var cl = DATA.clubs[p.club] || { color: "#1e293b" };
      return '<div class="fm-pitch-node" data-aw-pl="' + esc(p.id) + '" style="left:' + s.x + '%;top:' + s.y + '%;cursor:pointer;">' +
        '<div class="fm-node-dot" style="background:' + cl.color + ';border-color:#38bdf8;width:34px;height:34px;font-size:10.5px;">' + p.rating.toFixed(1) + '</div>' +
        '<div class="fm-node-name" style="max-width:92px;">' + esc(p.name.split(" ").slice(-1)[0]) + ' (' + esc(p.club) + ')</div>' +
      '</div>';
    }).join("");

    wrap.innerHTML =
      '<div class="card" style="margin-bottom:14px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">' +
          '<strong>2026–27 Season Awards Podiums &amp; Best XI</strong>' +
          '<div class="pill-row">' +
            [["ALL", "All Leagues"], ["PL", "Premier League"], ["LL", "La Liga"], ["UCL", "Champions League"]].map(function (c) {
              return '<button class="pill' + (awardsState.comp === c[0] ? ' active' : '') + '" data-aw-comp="' + c[0] + '">' + c[1] + '</button>';
            }).join("") +
          '</div>' +
        '</div>' +
        '<div class="award-grid">' +
          podium("Golden Boot (Goals)", byGoals, function (p) { return p.goals + " G"; }, "#10b981") +
          podium("Playmaker (Assists)", byAst, function (p) { return p.assists + " A"; }, "#3b82f6") +
          podium("Highest Season Rating", byRate, function (p) { return p.rating.toFixed(2); }, "#38bdf8") +
          (gks.length ? podium("Golden Glove (Clean Sheets)", gks, function (p) { return ((p.gkStats && p.gkStats.cleanSheets) || 0) + " CS"; }, "#f59e0b") : '') +
        '</div>' +
        '<div style="margin-top:14px;"><div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">AUTO-PICKED TEAM OF THE SEASON (4-3-3 BEST XI — CLICK ANY PLAYER TO OPEN HEATMAP)</div>' +
        '<div class="bestxi-pitch">' + nodes + '</div></div>' +
      '</div>';

    wrap.querySelectorAll("[data-aw-comp]").forEach(function (b) {
      b.addEventListener("click", function () { awardsState.comp = b.getAttribute("data-aw-comp"); renderPlayerAwardsAndXI(wrap); });
    });
    wrap.querySelectorAll("[data-aw-pl]").forEach(function (el) {
      el.addEventListener("click", function () { if (window.PitchIQFotMob) window.PitchIQFotMob.openPlayer(el.getAttribute("data-aw-pl")); });
    });
  }

  /* ===================== FEATURE 6: FULL MATCHWEEK VALUE SCANNER & PICK JOURNAL ===================== */
  function renderMatchweekScanner(wrap) {
    if (!wrap) return;
    var comp = scannerState.comp;
    var allComp = DATA.fixtures.filter(function (f) { return comp === "ALL" || f.comp === comp; });
    var rounds = {};
    allComp.forEach(function (f) { rounds[f.round] = true; });
    var rKeys = Object.keys(rounds).map(Number).sort(function (a, b) { return a - b; });
    var selRound = scannerState.round === "NEXT" ? (rKeys[0] || 17) : Number(scannerState.round);
    if (rKeys.indexOf(selRound) < 0) selRound = rKeys[0] || 17;

    var fxList = allComp.filter(function (f) { return Number(f.round) === selRound; });
    var bankroll = parseFloat((document.getElementById("val-bank-inp") || {}).value || 5000) || 5000;
    var kFrac = parseFloat((document.getElementById("val-kelly-sel") || {}).value || 0.25) || 0.25;

    var rowsHtml = fxList.map(function (fx) {
      var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg });
      var savedO = scannerState.oddsMap[fx.id] || {};
      var oH = savedO.h || "";
      var oD = savedO.d || "";
      var oA = savedO.a || "";

      var bestTxt = "Enter odds";
      var bestCol = "var(--text-dim)";
      [["H", pred.pHome, parseFloat(oH)], ["D", pred.pDraw, parseFloat(oD)], ["A", pred.pAway, parseFloat(oA)]].forEach(function (cand) {
        if (!isNaN(cand[2]) && cand[2] > 1.01) {
          var res = ENG.calcValueKelly(cand[1], cand[2], bankroll, kFrac);
          if (res && res.evPct > 0.5) {
            bestTxt = cand[0] + " +" + res.evPct.toFixed(1) + "% EV (&#8377;" + res.stake.toFixed(0) + ")";
            bestCol = "var(--win)";
          } else if (bestTxt === "Enter odds") {
            bestTxt = "No +EV edge";
            bestCol = "var(--text-muted)";
          }
        }
      });

      return '<tr>' +
        '<td><strong>' + esc(fx.home) + ' vs ' + esc(fx.away) + '</strong><div style="font-size:10px;color:var(--text-dim);">' + esc(fx.date) + ' &bull; ' + pct(pred.pHome, 0) + '/' + pct(pred.pDraw, 0) + '/' + pct(pred.pAway, 0) + '</div></td>' +
        '<td class="num">' + (1 / pred.pHome).toFixed(2) + '</td>' +
        '<td><input class="scan-inp" data-scan-fx="' + fx.id + '" data-scan-side="h" type="number" step="0.05" placeholder="' + (1 / pred.pHome).toFixed(2) + '" value="' + esc(oH) + '"></td>' +
        '<td><input class="scan-inp" data-scan-fx="' + fx.id + '" data-scan-side="d" type="number" step="0.05" placeholder="' + (1 / pred.pDraw).toFixed(2) + '" value="' + esc(oD) + '"></td>' +
        '<td><input class="scan-inp" data-scan-fx="' + fx.id + '" data-scan-side="a" type="number" step="0.05" placeholder="' + (1 / pred.pAway).toFixed(2) + '" value="' + esc(oA) + '"></td>' +
        '<td style="color:' + bestCol + ';font-weight:700;font-size:11.5px;">' + bestTxt + '</td>' +
      '</tr>';
    }).join("");

    wrap.innerHTML =
      '<div class="card" style="margin-top:16px;">' +
        '<div class="card-title" style="flex-wrap:wrap;">' +
          '<span>Full Matchweek Value Scanner (All ' + DATA.fixtures.length + ' Remaining Fixtures)</span>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<select id="scan-comp-sel" class="ctrl-select">' +
              '<option value="PL"' + (comp === "PL" ? ' selected' : '') + '>Premier League</option>' +
              '<option value="LL"' + (comp === "LL" ? ' selected' : '') + '>La Liga</option>' +
              '<option value="UCL"' + (comp === "UCL" ? ' selected' : '') + '>Champions League</option>' +
            '</select>' +
            '<select id="scan-round-sel" class="ctrl-select">' +
              rKeys.map(function (rk) { return '<option value="' + rk + '"' + (rk === selRound ? ' selected' : '') + '>' + esc(ENG.formatRoundLabel(comp, rk)) + '</option>'; }).join("") +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Fixture (Model %)</th><th class="num">Fair Home</th><th>Book H</th><th>Book D</th><th>Book A</th><th>Edge Verdict</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      '</div>';

    document.getElementById("scan-comp-sel").addEventListener("change", function (e) { scannerState.comp = e.target.value; scannerState.round = "NEXT"; renderMatchweekScanner(wrap); });
    document.getElementById("scan-round-sel").addEventListener("change", function (e) { scannerState.round = e.target.value; renderMatchweekScanner(wrap); });
    wrap.querySelectorAll(".scan-inp").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var id = inp.getAttribute("data-scan-fx"), sd = inp.getAttribute("data-scan-side");
        if (!scannerState.oddsMap[id]) scannerState.oddsMap[id] = {};
        scannerState.oddsMap[id][sd] = inp.value;
      });
      inp.addEventListener("change", function () { renderMatchweekScanner(wrap); });
    });
  }

  function autoGradeJournal() {
    var fm = window.PITCHIQ_FOTMOB_DATA;
    if (!fm || !Array.isArray(fm.pastMatches)) return;
    var changed = false;
    journal.forEach(function (entry) {
      if (entry.status !== "pending") return;
      var wonAll = true, anyLost = false, allResolved = true;
      (entry.legs || []).forEach(function (leg) {
        if (leg.result && leg.result !== "pending") {
          if (leg.result === "lost") anyLost = true;
          return;
        }
        var found = fm.pastMatches.find(function (m) {
          return m.comp === leg.comp && m.home === leg.home && m.away === leg.away && Math.abs(Date.parse(m.date) - Date.parse(leg.date || m.date)) <= 7 * 86400000;
        });
        if (!found) { allResolved = false; wonAll = false; return; }
        var actual = found.hs > found.as ? "home" : (found.as > found.hs ? "away" : "draw");
        leg.result = (leg.marketKey === actual) ? "won" : "lost";
        leg.score = found.hs + "-" + found.as;
        if (leg.result === "lost") anyLost = true;
        changed = true;
      });
      if (anyLost) { entry.status = "lost"; entry.payout = 0; changed = true; }
      else if (allResolved && wonAll) { entry.status = "won"; entry.payout = entry.stake * entry.fairOdds; changed = true; }
    });
    if (changed) saveJSON(JRN_KEY, journal);
  }

  function logSlipToJournal(slipItems, stake) {
    if (!slipItems || !slipItems.length) return;
    var combinedP = slipItems.reduce(function (a, b) { return a * b.prob; }, 1);
    var fairOdds = combinedP > 0 ? (1 / combinedP) : 1;
    var legs = slipItems.map(function (it) {
      var fx = DATA.fixtures.find(function (f) { return f.id === it.fixtureId; });
      return {
        fixtureId: it.fixtureId, comp: it.comp,
        home: fx ? fx.home : "", away: fx ? fx.away : "", date: fx ? fx.date : DATA.asOf,
        match: it.match, label: it.label, marketKey: it.marketKey, prob: it.prob, result: "pending"
      };
    });
    journal.unshift({
      id: "jrn-" + Date.now(), createdAt: new Date().toISOString().slice(0, 10),
      stake: Number(stake || 500), combinedProb: combinedP, fairOdds: fairOdds,
      status: "pending", payout: 0, legs: legs
    });
    saveJSON(JRN_KEY, journal);
    autoGradeJournal();
  }

  function getJournalSummary() {
    autoGradeJournal();
    var settled = journal.filter(function (j) { return j.status === "won" || j.status === "lost"; });
    var won = settled.filter(function (j) { return j.status === "won"; }).length;
    var staked = settled.reduce(function (a, b) { return a + b.stake; }, 0);
    var returned = settled.reduce(function (a, b) { return a + (b.payout || 0); }, 0);
    var roi = staked > 0 ? (((returned - staked) / staked) * 100) : 0;
    return { entries: journal, total: journal.length, settled: settled.length, won: won, staked: staked, returned: returned, roi: roi };
  }

  function clearJournal() {
    journal = []; saveJSON(JRN_KEY, journal);
  }

  /* ===================== FEATURE 7: SHAREABLE PNG CARDS & REAL H2H HISTORY ===================== */
  function getThemeColors() {
    var th = document.documentElement.getAttribute("data-theme") || "obsidian";
    if (th === "emerald") return { bg1: "#071410", bg2: "#102b23", border: "#1e4d3e", text: "#eefcf6", muted: "#8ec3b0", win: "#34d399", draw: "#fbbf24", acc: "#10b981" };
    if (th === "daylight") return { bg1: "#f4f6fb", bg2: "#ffffff", border: "#cbd5e1", text: "#0f172a", muted: "#475569", win: "#059669", draw: "#d97706", acc: "#2563eb" };
    return { bg1: "#0b0e14", bg2: "#161c29", border: "#242d40", text: "#f3f6fc", muted: "#9aa6be", win: "#10b981", draw: "#f59e0b", acc: "#3b82f6" };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawShareShield(ctx, code, cx, cy, sz) {
    var cl = (DATA.clubs && DATA.clubs[code]) || { color: "#334155", color2: "#fff" };
    ctx.save();
    ctx.translate(cx - sz / 2, cy - sz / 2);
    ctx.scale(sz / 36, sz / 36);
    ctx.beginPath(); ctx.moveTo(18, 2); ctx.lineTo(32, 7); ctx.lineTo(32, 17);
    ctx.bezierCurveTo(32, 25.5, 25.8, 31.4, 18, 34); ctx.bezierCurveTo(10.2, 31.4, 4, 25.5, 4, 17);
    ctx.lineTo(4, 7); ctx.closePath();
    ctx.fillStyle = cl.color; ctx.fill();
    ctx.strokeStyle = cl.color2 || "#fff"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#ffffff"; ctx.font = "800 9.5px Inter, Arial, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(code, 18, 19);
    ctx.restore();
  }

  function makeShareCanvas(title, subtitle) {
    var tc = getThemeColors();
    var c = document.createElement("canvas"); c.width = 1080; c.height = 1350;
    var ctx = c.getContext("2d");
    var g = ctx.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, tc.bg1); g.addColorStop(1, tc.bg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1350);

    roundRect(ctx, 48, 48, 984, 1254, 34);
    ctx.strokeStyle = tc.border; ctx.lineWidth = 4; ctx.stroke();

    // Brand badge
    roundRect(ctx, 90, 96, 76, 76, 20);
    var bg = ctx.createLinearGradient(90, 96, 166, 172);
    bg.addColorStop(0, "#10b981"); bg.addColorStop(1, "#2563eb");
    ctx.fillStyle = bg; ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "800 32px Inter, Arial, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("PQ", 128, 136);

    ctx.textAlign = "left";
    ctx.fillStyle = tc.text; ctx.font = "800 36px Inter, Arial, sans-serif"; ctx.fillText(title, 190, 122);
    ctx.fillStyle = tc.muted; ctx.font = "600 24px Inter, Arial, sans-serif"; ctx.fillText(subtitle, 190, 158);
    return { canvas: c, ctx: ctx, tc: tc };
  }

  function shareMatchCard(homeCode, awayCode, pred, metaLine, filename) {
    var s = makeShareCanvas("PitchIQ Match Forecast", metaLine);
    var ctx = s.ctx, tc = s.tc;
    var h = DATA.clubs[homeCode], a = DATA.clubs[awayCode];

    drawShareShield(ctx, homeCode, 250, 380, 160);
    drawShareShield(ctx, awayCode, 830, 380, 160);
    ctx.fillStyle = tc.text; ctx.textAlign = "center";
    ctx.font = "800 34px Inter, Arial, sans-serif"; ctx.fillText(h.short, 250, 505); ctx.fillText(a.short, 830, 505);
    ctx.fillStyle = tc.muted; ctx.font = "600 22px Inter, Arial, sans-serif";
    ctx.fillText("Elo " + h.elo, 250, 545); ctx.fillText("Elo " + a.elo, 830, 545);

    ctx.fillStyle = tc.win; ctx.font = "800 72px Inter, Arial, sans-serif";
    ctx.fillText(pred.lh.toFixed(2) + " - " + pred.la.toFixed(2), 540, 385);
    ctx.fillStyle = tc.muted; ctx.font = "700 22px Inter, Arial, sans-serif";
    ctx.fillText("PROJECTED EXPECTED GOALS", 540, 445);

    // 1X2 probability triad cards
    var boxes = [
      [h.code + " WIN", pct(pred.pHome, 1), tc.win],
      ["DRAW", pct(pred.pDraw, 1), tc.draw],
      [a.code + " WIN", pct(pred.pAway, 1), tc.acc]
    ];
    boxes.forEach(function (bx, i) {
      var x = 90 + i * 310;
      roundRect(ctx, x, 620, 280, 160, 22);
      ctx.fillStyle = tc.bg1; ctx.fill(); ctx.strokeStyle = tc.border; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = tc.muted; ctx.font = "700 22px Inter, Arial, sans-serif"; ctx.fillText(bx[0], x + 140, 668);
      ctx.fillStyle = bx[2]; ctx.font = "800 52px Inter, Arial, sans-serif"; ctx.fillText(bx[1], x + 140, 730);
    });

    // Stacked bar
    var bx0 = 90, bw = 900;
    ctx.fillStyle = tc.win; ctx.fillRect(bx0, 825, bw * pred.pHome, 24);
    ctx.fillStyle = tc.draw; ctx.fillRect(bx0 + bw * pred.pHome, 825, bw * pred.pDraw, 24);
    ctx.fillStyle = tc.acc; ctx.fillRect(bx0 + bw * (pred.pHome + pred.pDraw), 825, bw * pred.pAway, 24);

    // Market Summary Pills
    var mkts = [
      ["TOP SCORELINE", pred.topScore.label + " (" + pct(pred.topScore.prob, 1) + ")"],
      ["BOTH TEAMS SCORE", pct(pred.btts, 1)],
      ["OVER 2.5 GOALS", pct(pred.overs.o25, 1)],
      ["MODEL CONSENSUS", (pred.ensemble ? pred.ensemble.consensusLabel : "Ensemble v3")]
    ];
    mkts.forEach(function (mk, idx) {
      var col = idx % 2, row = Math.floor(idx / 2);
      var x = 90 + col * 465, y = 900 + row * 120;
      roundRect(ctx, x, y, 435, 96, 18);
      ctx.fillStyle = tc.bg1; ctx.fill(); ctx.strokeStyle = tc.border; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = tc.muted; ctx.font = "700 20px Inter, Arial, sans-serif"; ctx.fillText(mk[0], x + 28, y + 36);
      ctx.fillStyle = tc.text; ctx.font = "800 28px Inter, Arial, sans-serif"; ctx.fillText(mk[1], x + 28, y + 70);
    });

    ctx.textAlign = "center"; ctx.fillStyle = tc.muted; ctx.font = "600 22px Inter, Arial, sans-serif";
    ctx.fillText("Intelligence Engine v3 • Adaptive Dixon-Coles + Bradley-Terry Elo Ensemble", 540, 1225);
    ctx.fillText("pitchiq • statistical forecast for informational use only", 540, 1260);

    s.canvas.toBlob(function (blob) { triggerDownload(blob, filename || ("pitchiq-" + homeCode.toLowerCase() + "-vs-" + awayCode.toLowerCase() + ".png")); });
  }

  function sharePastMatchCard(m) {
    var s = makeShareCanvas("PitchIQ Match Report", m.comp + " " + ENG.formatRoundLabel(m.comp, m.round) + " • " + m.date);
    var ctx = s.ctx, tc = s.tc;
    var h = DATA.clubs[m.home], a = DATA.clubs[m.away];
    drawShareShield(ctx, m.home, 250, 380, 160); drawShareShield(ctx, m.away, 830, 380, 160);
    ctx.fillStyle = tc.text; ctx.textAlign = "center";
    ctx.font = "800 34px Inter, Arial, sans-serif"; ctx.fillText(h.short, 250, 505); ctx.fillText(a.short, 830, 505);
    ctx.font = "800 96px Inter, Arial, sans-serif"; ctx.fillText(m.hs + " - " + m.as, 540, 385);
    ctx.fillStyle = tc.muted; ctx.font = "700 24px Inter, Arial, sans-serif"; ctx.fillText("FULL TIME (HT " + m.ht + ")", 540, 450);

    var st = m.stats || {};
    var rows = [
      ["POSSESSION", (st.poss ? st.poss[0] : 50) + "%", (st.poss ? st.poss[1] : 50) + "%"],
      ["EXPECTED GOALS", (st.xg ? st.xg[0].toFixed(2) : "-"), (st.xg ? st.xg[1].toFixed(2) : "-")],
      ["SHOTS (ON TARGET)", (st.shots ? st.shots[0] : 0) + " (" + (st.sot ? st.sot[0] : 0) + ")", (st.shots ? st.shots[1] : 0) + " (" + (st.sot ? st.sot[1] : 0) + ")"],
      ["PASSES", String(st.passes ? st.passes[0] : 0), String(st.passes ? st.passes[1] : 0)]
    ];
    rows.forEach(function (rw, i) {
      var y = 600 + i * 110;
      roundRect(ctx, 90, y, 900, 86, 16);
      ctx.fillStyle = tc.bg1; ctx.fill(); ctx.strokeStyle = tc.border; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = tc.win; ctx.textAlign = "left"; ctx.font = "800 30px Inter, Arial, sans-serif"; ctx.fillText(rw[1], 124, y + 48);
      ctx.fillStyle = tc.muted; ctx.textAlign = "center"; ctx.font = "700 21px Inter, Arial, sans-serif"; ctx.fillText(rw[0], 540, y + 46);
      ctx.fillStyle = tc.acc; ctx.textAlign = "right"; ctx.font = "800 30px Inter, Arial, sans-serif"; ctx.fillText(rw[2], 956, y + 48);
    });

    roundRect(ctx, 90, 1080, 900, 110, 20);
    ctx.fillStyle = tc.bg1; ctx.fill(); ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 3; ctx.stroke();
    ctx.textAlign = "left"; ctx.fillStyle = tc.muted; ctx.font = "700 20px Inter, Arial, sans-serif"; ctx.fillText("PLAYER OF THE MATCH", 124, 1118);
    ctx.fillStyle = tc.text; ctx.font = "800 34px Inter, Arial, sans-serif"; ctx.fillText(m.motm.name, 124, 1160);
    ctx.textAlign = "right"; ctx.fillStyle = "#38bdf8"; ctx.font = "800 44px Inter, Arial, sans-serif"; ctx.fillText(m.motm.rating.toFixed(1), 954, 1146);

    s.canvas.toBlob(function (blob) { triggerDownload(blob, m.id + "-report.png"); });
  }

  function sharePlayerCard(p) {
    var s = makeShareCanvas("PitchIQ Player Card", getClubName(p.club) + " • " + p.pos + " • 2026–27 Season");
    var ctx = s.ctx, tc = s.tc;
    drawShareShield(ctx, p.club, 160, 320, 130);
    ctx.textAlign = "left"; ctx.fillStyle = tc.text; ctx.font = "800 52px Inter, Arial, sans-serif"; ctx.fillText(p.name, 255, 305);
    ctx.fillStyle = tc.muted; ctx.font = "600 26px Inter, Arial, sans-serif"; ctx.fillText("#" + p.num + " • " + p.role + " • " + p.nat, 255, 355);

    roundRect(ctx, 810, 260, 180, 120, 22);
    ctx.fillStyle = "#0284c7"; ctx.fill();
    ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = "700 20px Inter, Arial, sans-serif"; ctx.fillText("RATING", 900, 295);
    ctx.font = "800 52px Inter, Arial, sans-serif"; ctx.fillText(p.rating.toFixed(2), 900, 348);

    var metrics = [
      ["APPEARANCES", String(p.apps)], ["MINUTES", String(p.mins)],
      ["GOALS", String(p.goals)], ["ASSISTS", String(p.assists)],
      ["EXPECTED GOALS", p.xg.toFixed(1)], ["PASS ACCURACY", p.passAcc.toFixed(1) + "%"],
      ["KEY PASSES / 90", p.keyPasses90.toFixed(1)], ["TOP SPEED", p.topSpeed.toFixed(1) + " km/h"]
    ];
    metrics.forEach(function (mt, idx) {
      var col = idx % 2, row = Math.floor(idx / 2);
      var x = 90 + col * 465, y = 460 + row * 140;
      roundRect(ctx, x, y, 435, 114, 20);
      ctx.fillStyle = tc.bg1; ctx.fill(); ctx.strokeStyle = tc.border; ctx.lineWidth = 2; ctx.stroke();
      ctx.textAlign = "left"; ctx.fillStyle = tc.muted; ctx.font = "700 20px Inter, Arial, sans-serif"; ctx.fillText(mt[0], x + 28, y + 40);
      ctx.fillStyle = tc.win; ctx.font = "800 42px Inter, Arial, sans-serif"; ctx.fillText(mt[1], x + 28, y + 84);
    });

    ctx.textAlign = "center"; ctx.fillStyle = tc.muted; ctx.font = "600 22px Inter, Arial, sans-serif";
    ctx.fillText(p.compBreakdown || "", 540, 1140);
    ctx.fillText("PitchIQ Version 7 • FotMob-Style Season Analytics", 540, 1235);

    s.canvas.toBlob(function (blob) { triggerDownload(blob, "pitchiq-" + p.id + "-card.png"); });
  }

  function renderH2HPastMeetings(homeCode, awayCode) {
    var wrap = document.getElementById("h2h-past-meetings");
    if (!wrap) return;
    var hist = ENG.getHeadToHeadHistory(homeCode, awayCode);
    if (!hist.matches.length) {
      wrap.innerHTML = '<div style="color:var(--text-muted);font-size:12.5px;">No completed 2026–27 meetings between ' + esc(getClubName(homeCode)) + ' and ' + esc(getClubName(awayCode)) + ' in your synced database yet. Future meetings appear here automatically once completed.</div>';
      return;
    }
    wrap.innerHTML =
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
        '<div class="stat-box" style="gap:8px;"><span>' + esc(homeCode) + ' Wins</span><strong style="color:var(--win);">' + hist.hWins + '</strong></div>' +
        '<div class="stat-box" style="gap:8px;"><span>Draws</span><strong style="color:var(--draw);">' + hist.draws + '</strong></div>' +
        '<div class="stat-box" style="gap:8px;"><span>' + esc(awayCode) + ' Wins</span><strong style="color:var(--accent);">' + hist.aWins + '</strong></div>' +
        '<div class="stat-box" style="gap:8px;"><span>Aggregate Goals</span><strong>' + hist.hGoals + ' – ' + hist.aGoals + '</strong></div>' +
      '</div>' +
      hist.matches.map(function (m) {
        return '<div class="slip-item" style="cursor:pointer;" data-h2h-open="' + esc(m.id) + '">' +
          '<div><div style="font-size:10.5px;color:var(--text-muted);">' + m.comp + ' &bull; ' + esc(m.date) + ' &bull; ' + esc(m.venue) + '</div>' +
          '<div style="font-weight:700;">' + esc(getClubName(m.home)) + ' ' + m.hs + ' – ' + m.as + ' ' + esc(getClubName(m.away)) + '</div></div>' +
          '<span class="mini-btn">Match Report &#8599;</span></div>';
      }).join("");
    wrap.querySelectorAll("[data-h2h-open]").forEach(function (el) {
      el.addEventListener("click", function () { if (window.PitchIQFotMob) window.PitchIQFotMob.openMatch(el.getAttribute("data-h2h-open")); });
    });
  }

  window.PitchIQV7 = {
    isClubFav: isClubFav, toggleFavClub: toggleFavClub, pinClub: pinClub, getPinnedClub: function () { return favs.pinnedClub; },
    isPlayerFav: isPlayerFav, toggleFavPlayer: toggleFavPlayer,
    getFavs: function () { return favs; },
    renderCountdownBanner: renderCountdownBanner,
    downloadFixtureICS: downloadFixtureICS,
    downloadClubRunInICS: downloadClubRunInICS,
    renderUCLBracket: renderUCLBracket,
    renderJusticeTable: renderJusticeTable,
    renderTacticalMatrix: renderTacticalMatrix,
    renderAuditPanel: renderAuditPanel,
    renderPlayerAwardsAndXI: renderPlayerAwardsAndXI,
    renderMatchweekScanner: renderMatchweekScanner,
    logSlipToJournal: logSlipToJournal,
    autoGradeJournal: autoGradeJournal,
    getJournalSummary: getJournalSummary,
    clearJournal: clearJournal,
    shareMatchCard: shareMatchCard,
    sharePastMatchCard: sharePastMatchCard,
    sharePlayerCard: sharePlayerCard,
    renderH2HPastMeetings: renderH2HPastMeetings
  };
})();
