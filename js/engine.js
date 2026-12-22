/* PitchIQ Intelligence Engine v2 — Adaptive Dixon-Coles Poisson + Dynamic Elo + Recency Form + Backtester */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var _dynCache = null;

  function invalidateCache() {
    _dynCache = null;
  }

  function factorial(n) {
    if (n <= 1) return 1;
    var r = 1;
    for (var i = 2; i <= n; i++) r *= i;
    return r;
  }

  function poissonPMF(lambda, k) {
    if (lambda <= 0) return k === 0 ? 1 : 0;
    return Math.pow(lambda, k) * Math.exp(-lambda) / factorial(k);
  }

  function dixonColesTau(x, y, lh, la, rho) {
    if (x === 0 && y === 0) return Math.max(0.05, 1 - lh * la * rho);
    if (x === 0 && y === 1) return Math.max(0.05, 1 + lh * rho);
    if (x === 1 && y === 0) return Math.max(0.05, 1 + la * rho);
    if (x === 1 && y === 1) return Math.max(0.05, 1 - rho);
    return 1;
  }

  function samplePoisson(lambda) {
    var L = Math.exp(-lambda);
    var p = 1;
    var k = 0;
    do {
      k++;
      p *= Math.random();
    } while (p > L && k < 14);
    return k - 1;
  }

  function formatRoundLabel(comp, round) {
    var r = Number(round || 0);
    if (comp === "UCL") {
      if (r === 9) return "Knockout Play-offs";
      if (r === 10) return "Round of 16";
      if (r === 11) return "Quarter-finals";
      if (r === 12) return "Semi-finals";
      if (r === 13) return "Final";
    }
    return "Round " + r;
  }

  function getPastMatches() {
    var fm = window.PITCHIQ_FOTMOB_DATA;
    return (fm && Array.isArray(fm.pastMatches)) ? fm.pastMatches : [];
  }

  function parseDateMs(dateStr) {
    var ms = Date.parse(dateStr || "");
    return isNaN(ms) ? Date.now() : ms;
  }

  /* Build recency-weighted, opponent-adjusted club profiles strictly from matches before beforeDateMs */
  function buildDynamicProfiles(beforeDateMs) {
    var allMatches = getPastMatches();
    var refMs = beforeDateMs || (parseDateMs(DATA.asOf) + 86400000);
    var clubs = DATA.clubs;
    var globalAvg = 1.48;
    var stats = {};

    Object.keys(clubs).forEach(function (code) {
      stats[code] = {
        wSum: 0,
        attNum: 0,
        defNum: 0,
        hWSum: 0,
        hNet: 0,
        aWSum: 0,
        aNet: 0,
        recentMatches: [],
        h2h: {}
      };
    });

    allMatches.forEach(function (m) {
      var mMs = parseDateMs(m.date);
      if (beforeDateMs && mMs >= beforeDateMs) return;
      var h = clubs[m.home], a = clubs[m.away];
      if (!h || !a) return;

      var daysAgo = Math.max(0, (refMs - mMs) / 86400000);
      var w = Math.exp(-daysAgo / 45);
      if (w < 0.04) return;

      var xgH = (m.stats && m.stats.xg && m.stats.xg[0] != null && !isNaN(Number(m.stats.xg[0]))) ? Number(m.stats.xg[0]) : Number(m.hs || 0);
      var xgA = (m.stats && m.stats.xg && m.stats.xg[1] != null && !isNaN(Number(m.stats.xg[1]))) ? Number(m.stats.xg[1]) : Number(m.as || 0);
      var perfH = 0.65 * xgH + 0.35 * Number(m.hs || 0);
      var perfA = 0.65 * xgA + 0.35 * Number(m.as || 0);

      var oppDefFactorA = Math.max(0.65, Math.min(1.55, a.defXG / globalAvg));
      var oppDefFactorH = Math.max(0.65, Math.min(1.55, h.defXG / globalAvg));
      var oppAttFactorA = Math.max(0.65, Math.min(1.55, a.attXG / globalAvg));
      var oppAttFactorH = Math.max(0.65, Math.min(1.55, h.attXG / globalAvg));

      var adjAttH = (perfH / 1.09) / oppDefFactorA;
      var adjDefH = (perfA / 0.94) / oppAttFactorA;
      var adjAttA = (perfA / 0.94) / oppDefFactorH;
      var adjDefA = (perfH / 1.09) / oppAttFactorH;

      var sh = stats[m.home], sa = stats[m.away];
      sh.wSum += w; sh.attNum += w * adjAttH; sh.defNum += w * adjDefH;
      sa.wSum += w; sa.attNum += w * adjAttA; sa.defNum += w * adjDefA;

      sh.hWSum += w; sh.hNet += w * (perfH - perfA);
      sa.aWSum += w; sa.aNet += w * (perfA - perfH);

      var hPts = m.hs > m.as ? 3 : (m.hs === m.as ? 1 : 0);
      var aPts = m.as > m.hs ? 3 : (m.hs === m.as ? 1 : 0);
      sh.recentMatches.push({ dateMs: mMs, pts: hPts, gf: Number(m.hs || 0), ga: Number(m.as || 0), xg: xgH, xga: xgA });
      sa.recentMatches.push({ dateMs: mMs, pts: aPts, gf: Number(m.as || 0), ga: Number(m.hs || 0), xg: xgA, xga: xgH });

      if (!sh.h2h[m.away]) sh.h2h[m.away] = { w: 0, ptsSum: 0, gdSum: 0, n: 0 };
      if (!sa.h2h[m.home]) sa.h2h[m.home] = { w: 0, ptsSum: 0, gdSum: 0, n: 0 };
      sh.h2h[m.away].w += w; sh.h2h[m.away].ptsSum += w * (hPts - 1.5); sh.h2h[m.away].gdSum += w * (m.hs - m.as); sh.h2h[m.away].n += 1;
      sa.h2h[m.home].w += w; sa.h2h[m.home].ptsSum += w * (aPts - 1.5); sa.h2h[m.home].gdSum += w * (m.as - m.hs); sa.h2h[m.home].n += 1;
    });

    var PRIOR_W = 5.0;
    var out = {};
    Object.keys(clubs).forEach(function (code) {
      var c = clubs[code];
      var s = stats[code];
      var baseAtt = c.attXG / globalAvg;
      var baseDef = c.defXG / globalAvg;

      var attMult = (PRIOR_W * baseAtt + s.attNum) / (PRIOR_W + s.wSum);
      var defMult = (PRIOR_W * baseDef + s.defNum) / (PRIOR_W + s.wSum);

      s.recentMatches.sort(function (u, v) { return v.dateMs - u.dateMs; });
      var last5 = s.recentMatches.slice(0, 5);
      var recentFormPts = c.formPts;
      var finishingDelta = 0;
      if (last5.length > 0) {
        var sumP = 0, sumGF = 0, sumXG = 0;
        last5.forEach(function (rm) { sumP += rm.pts; sumGF += rm.gf; sumXG += rm.xg; });
        var eqPts = (sumP / last5.length) * 5;
        var fw = Math.min(0.65, last5.length / 7.5);
        recentFormPts = c.formPts * (1 - fw) + eqPts * fw;
        finishingDelta = Math.max(-0.06, Math.min(0.06, ((sumGF - sumXG) / last5.length) * 0.03));
      }

      var hEdge = s.hWSum > 0 ? (s.hNet / s.hWSum) : 0;
      var aEdge = s.aWSum > 0 ? (s.aNet / s.aWSum) : 0;
      var haRaw = (hEdge - aEdge) * 0.025;
      var haShrink = Math.min(1, Math.min(s.hWSum, s.aWSum) / 4.0);
      var homeOffset = Math.max(-0.06, Math.min(0.08, haRaw * haShrink));

      out[code] = {
        att: Math.max(0.45, Math.min(2.35, attMult)),
        def: Math.max(0.48, Math.min(2.15, defMult)),
        formPts: recentFormPts,
        finishingDelta: finishingDelta,
        homeOffset: homeOffset,
        sampleMatches: s.recentMatches.length,
        h2h: s.h2h
      };
    });

    return out;
  }

  function getDynamicProfiles() {
    if (!_dynCache) {
      _dynCache = buildDynamicProfiles(null);
    }
    return _dynCache;
  }

  function chooseRho(comp, isKnockout) {
    if (comp === "UCL") return isKnockout ? -0.14 : -0.08;
    if (comp === "PL") return -0.13;
    return -0.11;
  }

  function predictMatch(homeCode, awayCode, opts) {
    opts = opts || {};
    var clubs = DATA.clubs;
    var h = clubs[homeCode];
    var a = clubs[awayCode];
    if (!h || !a) return null;

    var comp = opts.comp || (h.league === a.league ? h.league : "UCL");
    var round = Number(opts.round || 0);
    var isKnockout = Boolean(opts.knockout) || (comp === "UCL" && round >= 9);
    var leg = Number(opts.leg || (opts.neutral ? 0 : 1));
    var avgG = (DATA.leagueAvgGoals && DATA.leagueAvgGoals[comp]) || 1.48;
    var neutral = Boolean(opts.neutral) || (comp === "UCL" && round === 13);

    var profiles = opts._profiles || (opts.useBaselineOnly ? null : getDynamicProfiles());
    var globalAvg = 1.48;
    var hProf = profiles ? profiles[homeCode] : { att: h.attXG / globalAvg, def: h.defXG / globalAvg, formPts: h.formPts, finishingDelta: 0, homeOffset: 0, sampleMatches: 0, h2h: {} };
    var aProf = profiles ? profiles[awayCode] : { att: a.attXG / globalAvg, def: a.defXG / globalAvg, formPts: a.formPts, finishingDelta: 0, homeOffset: 0, sampleMatches: 0, h2h: {} };

    var baseHomeAdv = neutral ? 1.0 : (comp === "UCL" ? (isKnockout ? 1.125 : 1.11) : 1.135);
    var baseAwayPen = neutral ? 1.0 : (comp === "UCL" ? (isKnockout ? 0.92 : 0.935) : 0.915);
    var fortressAdj = neutral ? 0 : (hProf.homeOffset * 0.85);
    var homeAdv = baseHomeAdv + fortressAdj;
    var awayPen = baseAwayPen - fortressAdj * 0.5;

    var homeInj = Number(opts.homeInjury || 0);
    var awayInj = Number(opts.awayInjury || 0);
    var homeRest = Number(opts.homeRest !== undefined ? opts.homeRest : 4);
    var awayRest = Number(opts.awayRest !== undefined ? opts.awayRest : 4);
    var weather = opts.weather || "clear";
    var tempo = opts.tempo || "normal";

    var injH = Math.max(0.68, 1 - homeInj * 0.0085);
    var injA = Math.max(0.68, 1 - awayInj * 0.0085);
    var defInjH = 1 + homeInj * 0.004;
    var defInjA = 1 + awayInj * 0.004;

    var restH = Math.max(0.91, Math.min(1.06, 1 + (homeRest - 4) * 0.015));
    var restA = Math.max(0.91, Math.min(1.06, 1 + (awayRest - 4) * 0.015));

    var wMult = weather === "rain" ? 0.93 : (weather === "wind" ? 0.90 : 1.0);
    var tMult = tempo === "cagey" ? 0.87 : (tempo === "high" ? 1.14 : 1.0);

    var koMult = 1.0;
    if (isKnockout) {
      if (round === 13 || neutral) koMult = 0.91;
      else if (leg === 1) koMult = 0.94;
      else if (leg === 2) koMult = 1.02;
    }

    var eloDiff = (h.elo - a.elo) + (neutral ? 0 : 48);
    var eloBoostH = Math.max(0.83, Math.min(1.20, 1 + eloDiff * 0.00030));
    var eloBoostA = Math.max(0.83, Math.min(1.20, 1 - eloDiff * 0.00030));

    var formDiff = (hProf.formPts - aProf.formPts) * 0.011;

    var h2hEdge = 0;
    var h2hGames = 0;
    if (hProf.h2h && hProf.h2h[awayCode]) {
      var rec = hProf.h2h[awayCode];
      h2hGames = rec.n;
      var rawH2H = (rec.ptsSum / Math.max(1, rec.w)) * 0.02 + (rec.gdSum / Math.max(1, rec.w)) * 0.006;
      var shrink = Math.min(1, rec.n / 3.0);
      h2hEdge = Math.max(-0.04, Math.min(0.04, rawH2H * shrink));
    }

    var finH = 1 + hProf.finishingDelta;
    var finA = 1 + aProf.finishingDelta;

    var lh = avgG * hProf.att * aProf.def * homeAdv * injH * defInjA * restH * eloBoostH * (1 + formDiff + h2hEdge) * finH * wMult * tMult * koMult;
    var la = avgG * aProf.att * hProf.def * awayPen * injA * defInjH * restA * eloBoostA * (1 - formDiff - h2hEdge) * finA * wMult * tMult * koMult;

    lh = Math.max(0.22, Math.min(4.6, lh));
    la = Math.max(0.18, Math.min(4.2, la));

    var rho = chooseRho(comp, isKnockout);
    var maxG = 7;
    var matrix = [];
    var totalProb = 0;

    for (var i = 0; i <= maxG; i++) {
      var row = [];
      for (var j = 0; j <= maxG; j++) {
        var baseP = poissonPMF(lh, i) * poissonPMF(la, j);
        var tau = dixonColesTau(i, j, lh, la, rho);
        var p = Math.max(0, baseP * tau);
        row.push(p);
        totalProb += p;
      }
      matrix.push(row);
    }

    var pHome = 0, pDraw = 0, pAway = 0;
    var bttsYes = 0;
    var over15 = 0, over25 = 0, over35 = 0, over45 = 0;
    var homeClean = 0, awayClean = 0;
    var winToNilH = 0, winToNilA = 0;
    var homeMinus15 = 0, awayMinus15 = 0, homePlus05 = 0, awayPlus05 = 0;
    var hGoalDist = [0, 0, 0, 0, 0];
    var aGoalDist = [0, 0, 0, 0, 0];
    var scorelines = [];

    for (var x = 0; x <= maxG; x++) {
      for (var y = 0; y <= maxG; y++) {
        var np = matrix[x][y] / totalProb;
        matrix[x][y] = np;
        if (x > y) pHome += np;
        else if (x === y) pDraw += np;
        else pAway += np;

        if (x > 0 && y > 0) bttsYes += np;
        if (x + y >= 2) over15 += np;
        if (x + y >= 3) over25 += np;
        if (x + y >= 4) over35 += np;
        if (x + y >= 5) over45 += np;
        if (y === 0) homeClean += np;
        if (x === 0) awayClean += np;
        if (x > 0 && y === 0) winToNilH += np;
        if (y > 0 && x === 0) winToNilA += np;
        if (x - y >= 2) homeMinus15 += np;
        if (y - x >= 2) awayMinus15 += np;
        if (x >= y) homePlus05 += np;
        if (y >= x) awayPlus05 += np;

        hGoalDist[Math.min(4, x)] += np;
        aGoalDist[Math.min(4, y)] += np;

        if (x <= 5 && y <= 5) {
          scorelines.push({ home: x, away: y, prob: np, label: x + "-" + y });
        }
      }
    }

    scorelines.sort(function (u, v) { return v.prob - u.prob; });

    var toAdvanceHome = null, toAdvanceAway = null;
    if (isKnockout) {
      var etEdge = 0.50 + Math.max(-0.14, Math.min(0.14, (h.elo - a.elo) / 1400)) + (neutral ? 0 : 0.025);
      toAdvanceHome = pHome + pDraw * etEdge;
      toAdvanceAway = 1 - toAdvanceHome;
    }

    var htShare = 0.44;
    var lhHT = lh * htShare, laHT = la * htShare;
    var lh2 = lh * (1 - htShare), la2 = la * (1 - htShare);
    var htft = { HH: 0, HD: 0, HA: 0, DH: 0, DD: 0, DA: 0, AH: 0, AD: 0, AA: 0 };
    for (var hx = 0; hx <= 3; hx++) {
      for (var hy = 0; hy <= 3; hy++) {
        var p1 = poissonPMF(lhHT, hx) * poissonPMF(laHT, hy);
        var htRes = hx > hy ? "H" : (hx === hy ? "D" : "A");
        for (var sx = 0; sx <= 3; sx++) {
          for (var sy = 0; sy <= 3; sy++) {
            var p2 = poissonPMF(lh2, sx) * poissonPMF(la2, sy);
            var fx = hx + sx, fy = hy + sy;
            var ftRes = fx > fy ? "H" : (fx === fy ? "D" : "A");
            htft[htRes + ftRes] += p1 * p2;
          }
        }
      }
    }
    var htftSum = Object.keys(htft).reduce(function (acc, k) { return acc + htft[k]; }, 0);
    Object.keys(htft).forEach(function (k) { htft[k] = htft[k] / htftSum; });

    var possH = Math.max(28, Math.min(72, h.poss + (50 - a.poss) * 0.55 + (neutral ? 0 : 2.1)));
    var sotH = Math.max(1.8, lh * 2.15 + h.sot * 0.28);
    var sotA = Math.max(1.4, la * 2.15 + a.sot * 0.28);
    var cornersH = Math.max(2.0, h.corners * 0.65 + possH * 0.045);
    var cornersA = Math.max(1.8, a.corners * 0.65 + (100 - possH) * 0.045);
    var cardsH = Math.max(0.8, h.cards * 0.8 + (a.elo > h.elo ? 0.2 : -0.1) + (isKnockout ? 0.35 : 0));
    var cardsA = Math.max(0.9, a.cards * 0.85 + (neutral ? 0 : 0.22) + (isKnockout ? 0.35 : 0));

    var maxProb = Math.max(pHome, pDraw, pAway);
    var favSide = pHome >= pAway && pHome >= pDraw ? "home" : (pAway >= pHome && pAway >= pDraw ? "away" : "draw");
    var pickLabel = favSide === "home" ? h.name + " Win" : (favSide === "away" ? a.name + " Win" : "Draw");
    var confLabel = maxProb >= 0.65 ? "High" : (maxProb >= 0.50 ? "Medium" : "Coin Flip");

    var factors = [
      { label: "Elo Rating Gap", homePct: ((eloBoostH - 1) * 100), detail: h.code + " " + h.elo + " vs " + a.code + " " + a.elo },
      { label: "Recency-Weighted Form", homePct: (formDiff * 100), detail: hProf.formPts.toFixed(1) + " vs " + aProf.formPts.toFixed(1) + " pts (last 5 equivalent)" },
      { label: "Home Fortress Advantage", homePct: neutral ? 0 : ((homeAdv - 1) * 100), detail: neutral ? "Neutral venue (no edge)" : ("Venue boost +" + ((homeAdv - 1) * 100).toFixed(1) + "%") },
      { label: "Clinical Finishing Blend", homePct: ((hProf.finishingDelta - aProf.finishingDelta) * 100), detail: "Actual goals minus Expected Goals trend" },
      { label: "Head-to-Head History", homePct: (h2hEdge * 100), detail: h2hGames ? (h2hGames + " recent meeting(s) in database") : "No recent meetings logged" },
      { label: "Injury and Rest Delta", homePct: ((injH * restH - injA * restA) * 100), detail: "Injuries " + homeInj + "%/" + awayInj + "%, Rest " + homeRest + "d/" + awayRest + "d" },
      { label: "Stage and Tempo Factor", homePct: ((koMult * wMult * tMult - 1) * 100), detail: (isKnockout ? (formatRoundLabel(comp, round) + " (rho " + rho.toFixed(2) + ")") : (comp + " regular (rho " + rho.toFixed(2) + ")")) }
    ];

    var heat6 = [];
    for (var rx = 0; rx <= 5; rx++) {
      var hr = [];
      for (var ry = 0; ry <= 5; ry++) hr.push(matrix[rx][ry]);
      heat6.push(hr);
    }

    return {
      homeCode: homeCode, awayCode: awayCode, comp: comp, round: round,
      isKnockout: isKnockout, neutral: neutral, rho: rho, lh: lh, la: la,
      pHome: pHome, pDraw: pDraw, pAway: pAway,
      toAdvance: isKnockout ? { home: toAdvanceHome, away: toAdvanceAway } : null,
      doubleChance: { hd: homePlus05, ad: awayPlus05, ha: pHome + pAway },
      btts: bttsYes, bttsNo: 1 - bttsYes,
      overs: { o15: over15, u15: 1 - over15, o25: over25, u25: 1 - over25, o35: over35, u35: 1 - over35, o45: over45, u45: 1 - over45 },
      cleanSheets: { home: homeClean, away: awayClean },
      winToNil: { home: winToNilH, away: winToNilA },
      asianHandicap: { homeMinus15: homeMinus15, awayMinus15: awayMinus15 },
      hGoalDist: hGoalDist, aGoalDist: aGoalDist, htft: htft, heat6: heat6,
      scorelines: scorelines.slice(0, 6), topScore: scorelines[0],
      factors: factors, sampleDepth: { home: hProf.sampleMatches, away: aProf.sampleMatches },
      stats: { possH: possH, possA: 100 - possH, sotH: sotH, sotA: sotA, cornersH: cornersH, cornersA: cornersA, cardsH: cardsH, cardsA: cardsA, totalGoalsExp: lh + la, eloDiff: h.elo - a.elo },
      favSide: favSide, pickLabel: pickLabel, confidence: maxProb, confLabel: confLabel,
      isUpsetAlert: (favSide === "away" && pAway >= 0.40 && !neutral && a.elo < h.elo + 80) || (h.elo - a.elo > 130 && pHome < 0.56)
    };
  }

  /* Walk-Forward Self-Backtesting Engine (zero future peeking) */
  function evaluateBacktest() {
    var matches = getPastMatches().slice().sort(function (u, v) { return u.date.localeCompare(v.date); });
    if (!matches.length) return null;

    var correct1x2 = 0, correctO25 = 0, correctBTTS = 0;
    var brierSum = 0, logLossSum = 0;
    var buckets = [
      { label: "< 45%", min: 0, max: 0.45, n: 0, hits: 0, sumP: 0 },
      { label: "45% – 60%", min: 0.45, max: 0.60, n: 0, hits: 0, sumP: 0 },
      { label: "60% – 75%", min: 0.60, max: 0.75, n: 0, hits: 0, sumP: 0 },
      { label: "75%+", min: 0.75, max: 1.01, n: 0, hits: 0, sumP: 0 }
    ];

    var evaluated = 0;
    var profileCacheByDate = {};
    matches.forEach(function (m) {
      var preProfiles = profileCacheByDate[m.date];
      if (!preProfiles) {
        preProfiles = buildDynamicProfiles(parseDateMs(m.date));
        profileCacheByDate[m.date] = preProfiles;
      }
      var pred = predictMatch(m.home, m.away, { comp: m.comp, round: m.round, _profiles: preProfiles });
      if (!pred) return;

      evaluated++;
      var actualSide = m.hs > m.as ? "home" : (m.as > m.hs ? "away" : "draw");
      if (pred.favSide === actualSide) correct1x2++;

      var actualO25 = (m.hs + m.as) >= 3;
      if ((pred.overs.o25 >= 0.5) === actualO25) correctO25++;

      var actualBTTS = (m.hs > 0 && m.as > 0);
      if ((pred.btts >= 0.5) === actualBTTS) correctBTTS++;

      var oH = actualSide === "home" ? 1 : 0;
      var oD = actualSide === "draw" ? 1 : 0;
      var oA = actualSide === "away" ? 1 : 0;
      brierSum += Math.pow(pred.pHome - oH, 2) + Math.pow(pred.pDraw - oD, 2) + Math.pow(pred.pAway - oA, 2);

      var pActual = actualSide === "home" ? pred.pHome : (actualSide === "draw" ? pred.pDraw : pred.pAway);
      logLossSum += -Math.log(Math.max(0.01, pActual));

      for (var b = 0; b < buckets.length; b++) {
        if (pred.confidence >= buckets[b].min && pred.confidence < buckets[b].max) {
          buckets[b].n++;
          buckets[b].sumP += pred.confidence;
          if (pred.favSide === actualSide) buckets[b].hits++;
          break;
        }
      }
    });

    if (!evaluated) return null;
    return {
      totalMatches: evaluated,
      hitRate1x2: (correct1x2 / evaluated) * 100,
      brierScore: brierSum / evaluated,
      logLoss: logLossSum / evaluated,
      hitRateO25: (correctO25 / evaluated) * 100,
      hitRateBTTS: (correctBTTS / evaluated) * 100,
      buckets: buckets
    };
  }

  function computeAnalyticalTable(comp, overrides) {
    overrides = overrides || {};
    var base = DATA.standings[comp] || [];
    var map = {};
    base.forEach(function (row) {
      map[row.code] = {
        code: row.code, basePts: row.pts,
        p: row.p, w: row.w, d: row.d, l: row.l,
        gf: row.gf, ga: row.ga, pts: row.pts,
        xPtsRem: 0, xGfRem: 0, xGaRem: 0, remGames: 0
      };
    });

    var compFixtures = DATA.fixtures.filter(function (f) {
      return f.comp === comp && (comp !== "UCL" || Number(f.round || 0) <= 8);
    });

    compFixtures.forEach(function (fx) {
      var hRow = map[fx.home], aRow = map[fx.away];
      if (!hRow || !aRow) return;
      var ov = overrides[fx.id];
      if (ov && ov.h !== undefined && ov.a !== undefined && ov.h !== null && ov.a !== null) {
        hRow.p += 1; aRow.p += 1;
        hRow.gf += ov.h; hRow.ga += ov.a;
        aRow.gf += ov.a; aRow.ga += ov.h;
        if (ov.h > ov.a) { hRow.w += 1; hRow.pts += 3; aRow.l += 1; }
        else if (ov.h < ov.a) { aRow.w += 1; aRow.pts += 3; hRow.l += 1; }
        else { hRow.d += 1; hRow.pts += 1; aRow.d += 1; aRow.pts += 1; }
      } else {
        var pred = predictMatch(fx.home, fx.away, { comp: comp, round: fx.round, neutral: Boolean(fx.neutral) });
        hRow.xPtsRem += pred.pHome * 3 + pred.pDraw;
        aRow.xPtsRem += pred.pAway * 3 + pred.pDraw;
        hRow.xGfRem += pred.lh; hRow.xGaRem += pred.la;
        aRow.xGfRem += pred.la; aRow.xGaRem += pred.lh;
        hRow.remGames += 1; aRow.remGames += 1;
      }
    });

    var rows = Object.keys(map).map(function (c) {
      var r = map[c];
      var projPts = r.pts + r.xPtsRem;
      var projGf = r.gf + r.xGfRem;
      var projGa = r.ga + r.xGaRem;
      return {
        code: r.code, currP: r.p, projP: r.p + r.remGames,
        currPts: r.pts, projPts: projPts, projGf: projGf, projGa: projGa,
        projGd: projGf - projGa, baseRank: 0, remGames: r.remGames, xPtsRem: r.xPtsRem
      };
    });

    var currSorted = base.slice().sort(function (u, v) {
      return (v.pts - u.pts) || ((v.gf - v.ga) - (u.gf - u.ga)) || (v.gf - u.gf);
    });
    currSorted.forEach(function (r, idx) {
      rows.forEach(function (rr) { if (rr.code === r.code) rr.baseRank = idx + 1; });
    });

    rows.sort(function (u, v) {
      return (v.projPts - u.projPts) || (v.projGd - u.projGd) || (v.projGf - u.projGf);
    });
    rows.forEach(function (r, idx) {
      r.projRank = idx + 1;
      r.delta = r.baseRank - r.projRank;
    });
    return rows;
  }

  function runMonteCarloAsync(comp, runs, overrides, onProgress, onDone) {
    overrides = overrides || {};
    var base = DATA.standings[comp] || [];
    var nTeams = base.length;
    var idxByCode = {};
    base.forEach(function (r, i) { idxByCode[r.code] = i; });

    var basePts = base.map(function (r) { return r.pts; });
    var baseGf = base.map(function (r) { return r.gf; });
    var baseGa = base.map(function (r) { return r.ga; });

    var compFixtures = DATA.fixtures.filter(function (f) {
      return f.comp === comp && (comp !== "UCL" || Number(f.round || 0) <= 8);
    });
    var simFixtures = [];
    compFixtures.forEach(function (fx) {
      var hi = idxByCode[fx.home], ai = idxByCode[fx.away];
      if (hi === undefined || ai === undefined) return;
      var ov = overrides[fx.id];
      if (ov && ov.h !== null && ov.a !== null && ov.h !== undefined && ov.a !== undefined) {
        baseGf[hi] += ov.h; baseGa[hi] += ov.a;
        baseGf[ai] += ov.a; baseGa[ai] += ov.h;
        if (ov.h > ov.a) basePts[hi] += 3;
        else if (ov.h < ov.a) basePts[ai] += 3;
        else { basePts[hi] += 1; basePts[ai] += 1; }
      } else {
        var pred = predictMatch(fx.home, fx.away, { comp: comp, round: fx.round, neutral: Boolean(fx.neutral) });
        simFixtures.push({ hi: hi, ai: ai, lh: pred.lh, la: pred.la });
      }
    });

    var stats = base.map(function (r) {
      return {
        code: r.code, sumPts: 0, sumGd: 0,
        title: 0, top4: 0, top6: 0, top8: 0, top24: 0, bottom3: 0,
        minPts: 999, maxPts: 0
      };
    });

    var done = 0;
    var chunk = Math.max(20, Math.floor(runs / 25));

    function step() {
      var target = Math.min(runs, done + chunk);
      for (var s = done; s < target; s++) {
        var pts = basePts.slice(), gf = baseGf.slice(), ga = baseGa.slice();
        for (var k = 0; k < simFixtures.length; k++) {
          var sf = simFixtures[k];
          var gh = samplePoisson(sf.lh), gaG = samplePoisson(sf.la);
          gf[sf.hi] += gh; ga[sf.hi] += gaG;
          gf[sf.ai] += gaG; ga[sf.ai] += gh;
          if (gh > gaG) pts[sf.hi] += 3;
          else if (gh < gaG) pts[sf.ai] += 3;
          else { pts[sf.hi] += 1; pts[sf.ai] += 1; }
        }
        var order = [];
        for (var i = 0; i < nTeams; i++) order.push({ i: i, pts: pts[i], gd: gf[i] - ga[i], gf: gf[i] });
        order.sort(function (u, v) { return (v.pts - u.pts) || (v.gd - u.gd) || (v.gf - u.gf); });

        for (var pos = 0; pos < nTeams; pos++) {
          var st = stats[order[pos].i];
          st.sumPts += order[pos].pts;
          st.sumGd += order[pos].gd;
          if (order[pos].pts < st.minPts) st.minPts = order[pos].pts;
          if (order[pos].pts > st.maxPts) st.maxPts = order[pos].pts;
          if (pos === 0) st.title++;
          if (pos < 4) st.top4++;
          if (pos < 6) st.top6++;
          if (pos < 8) st.top8++;
          if (pos < 24) st.top24++;
          if (pos >= nTeams - 3) st.bottom3++;
        }
      }
      done = target;
      if (onProgress) onProgress(done / runs);
      if (done < runs) setTimeout(step, 12);
      else {
        var out = stats.map(function (st) {
          return {
            code: st.code, avgPts: st.sumPts / runs, avgGd: st.sumGd / runs,
            minPts: st.minPts, maxPts: st.maxPts,
            titlePct: (st.title / runs) * 100,
            top4Pct: (st.top4 / runs) * 100,
            top6Pct: (st.top6 / runs) * 100,
            top8Pct: (st.top8 / runs) * 100,
            playoffPct: ((st.top24 - st.top8) / runs) * 100,
            relPct: comp === "UCL" ? ((runs - st.top24) / runs) * 100 : (st.bottom3 / runs) * 100
          };
        });
        out.sort(function (u, v) { return (v.avgPts - u.avgPts) || (v.avgGd - u.avgGd); });
        onDone(out);
      }
    }
    setTimeout(step, 10);
  }

  var TZ_OFFSETS = { IST: 0, GMT: -330, CET: -270, EST: -630 };

  function formatKickoff(dateStr, timeIST, tz) {
    tz = tz || "IST";
    var offsetMin = TZ_OFFSETS[tz] || 0;
    var parts = dateStr.split("-").map(Number);
    var tparts = timeIST.split(":").map(Number);
    var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], tparts[0], tparts[1] + offsetMin));
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var d = String(dt.getUTCDate()).padStart(2, "0");
    var m = months[dt.getUTCMonth()];
    var hh = String(dt.getUTCHours()).padStart(2, "0");
    var mm = String(dt.getUTCMinutes()).padStart(2, "0");
    return { dateLabel: d + " " + m + " " + dt.getUTCFullYear(), timeLabel: hh + ":" + mm + " " + tz, monthKey: dt.getUTCFullYear() + "-" + String(dt.getUTCMonth() + 1).padStart(2, "0") };
  }

  function gcd(a, b) {
    while (b) { var t = b; b = a % b; a = t; }
    return a;
  }

  function formatOdds(prob, fmt) {
    if (!prob || prob <= 0.001) return "-";
    var dec = 1 / prob;
    if (fmt === "fractional") {
      var num = Math.max(0.05, dec - 1);
      var denom = num < 1 ? 100 : 10;
      num = Math.round(num * denom);
      var g = gcd(Math.max(1, num), denom);
      return (num / g) + "/" + (denom / g);
    }
    if (fmt === "american") {
      if (dec >= 2) return "+" + Math.round((dec - 1) * 100);
      return String(Math.round(-100 / (dec - 1)));
    }
    return dec.toFixed(2);
  }

  function calcValueKelly(modelProb, bookDecimalOdds, bankroll, fraction) {
    if (!bookDecimalOdds || bookDecimalOdds <= 1.01) return null;
    var impliedProb = 1 / bookDecimalOdds;
    var evPct = (modelProb * bookDecimalOdds - 1) * 100;
    var b = bookDecimalOdds - 1;
    var kellyFull = ((b * modelProb) - (1 - modelProb)) / b;
    var kellyAdj = Math.max(0, kellyFull * (fraction || 0.25));
    var stake = (bankroll || 1000) * kellyAdj;
    return {
      impliedProb: impliedProb * 100,
      edgePct: (modelProb - impliedProb) * 100,
      evPct: evPct,
      kellyPct: kellyAdj * 100,
      stake: stake,
      isValue: evPct > 0.5
    };
  }

  function getClubRunIn(code) {
    var club = DATA.clubs[code];
    if (!club) return [];
    var fxs = DATA.fixtures.filter(function (f) { return f.home === code || f.away === code; });
    fxs.sort(function (u, v) { return u.date.localeCompare(v.date); });
    return fxs.map(function (f) {
      var isHome = f.home === code;
      var oppCode = isHome ? f.away : f.home;
      var opp = DATA.clubs[oppCode];
      var pred = predictMatch(f.home, f.away, { comp: f.comp, round: f.round, neutral: Boolean(f.neutral), knockout: Boolean(f.knockout), leg: f.leg });
      var winP = isHome ? pred.pHome : pred.pAway;
      var fdr = winP >= 0.68 ? 1 : (winP >= 0.54 ? 2 : (winP >= 0.39 ? 3 : (winP >= 0.26 ? 4 : 5)));
      return {
        id: f.id, comp: f.comp, round: f.round, roundLabel: formatRoundLabel(f.comp, f.round),
        date: f.date, isHome: isHome, oppCode: oppCode, oppName: opp.name,
        winProb: winP, expPts: winP * 3 + pred.pDraw, fdr: fdr
      };
    });
  }

  window.PitchIQEngine = {
    predictMatch: predictMatch,
    computeAnalyticalTable: computeAnalyticalTable,
    runMonteCarloAsync: runMonteCarloAsync,
    evaluateBacktest: evaluateBacktest,
    invalidateCache: invalidateCache,
    formatRoundLabel: formatRoundLabel,
    formatKickoff: formatKickoff,
    formatOdds: formatOdds,
    calcValueKelly: calcValueKelly,
    getClubRunIn: getClubRunIn,
    samplePoisson: samplePoisson
  };
})();
