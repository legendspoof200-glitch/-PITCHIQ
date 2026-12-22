/* PitchIQ Prediction Engine — Dixon-Coles Adjusted Poisson + Elo + Monte Carlo */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;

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

  function predictMatch(homeCode, awayCode, opts) {
    opts = opts || {};
    var clubs = DATA.clubs;
    var h = clubs[homeCode];
    var a = clubs[awayCode];
    if (!h || !a) return null;

    var comp = opts.comp || (h.league === a.league ? h.league : "UCL");
    var avgG = (DATA.leagueAvgGoals && DATA.leagueAvgGoals[comp]) || 1.48;
    var neutral = Boolean(opts.neutral);
    var homeAdv = neutral ? 1.0 : (comp === "UCL" ? 1.11 : 1.135);
    var awayPen = neutral ? 1.0 : (comp === "UCL" ? 0.935 : 0.915);

    // Modifiers from sliders / tactical lab
    var homeInj = Number(opts.homeInjury || 0); // 0 to 30 (%)
    var awayInj = Number(opts.awayInjury || 0);
    var homeRest = Number(opts.homeRest !== undefined ? opts.homeRest : 4);
    var awayRest = Number(opts.awayRest !== undefined ? opts.awayRest : 4);
    var weather = opts.weather || "clear"; // clear, rain, wind
    var tempo = opts.tempo || "normal"; // cagey, normal, high

    var injH = Math.max(0.68, 1 - homeInj * 0.0085);
    var injA = Math.max(0.68, 1 - awayInj * 0.0085);
    var defInjH = 1 + homeInj * 0.004;
    var defInjA = 1 + awayInj * 0.004;

    var restH = Math.max(0.91, Math.min(1.06, 1 + (homeRest - 4) * 0.015));
    var restA = Math.max(0.91, Math.min(1.06, 1 + (awayRest - 4) * 0.015));

    var wMult = weather === "rain" ? 0.93 : (weather === "wind" ? 0.90 : 1.0);
    var tMult = tempo === "cagey" ? 0.87 : (tempo === "high" ? 1.14 : 1.0);

    // Base attack/defense strength relative to global average
    var globalAvg = 1.48;
    var hAtt = h.attXG / globalAvg;
    var hDef = h.defXG / globalAvg;
    var aAtt = a.attXG / globalAvg;
    var aDef = a.defXG / globalAvg;

    // Elo differential gentle nudge
    var eloDiff = (h.elo - a.elo) + (neutral ? 0 : 48);
    var eloBoostH = Math.max(0.84, Math.min(1.18, 1 + eloDiff * 0.00028));
    var eloBoostA = Math.max(0.84, Math.min(1.18, 1 - eloDiff * 0.00028));

    // Form nudge (last 5 equivalent pts out of 15)
    var formDiff = (h.formPts - a.formPts) * 0.01;

    var lh = avgG * hAtt * aDef * homeAdv * injH * defInjA * restH * eloBoostH * (1 + formDiff) * wMult * tMult;
    var la = avgG * aAtt * hDef * awayPen * injA * defInjH * restA * eloBoostA * (1 - formDiff) * wMult * tMult;

    lh = Math.max(0.22, Math.min(4.6, lh));
    la = Math.max(0.18, Math.min(4.2, la));

    // Dixon-Coles correlation rho
    var rho = -0.11;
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
    var hGoalDist = [0, 0, 0, 0, 0]; // 0,1,2,3,4+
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

    // Half-time / Full-time 9-way approximation using 44% first-half goal share
    var htShare = 0.44;
    var lhHT = lh * htShare, laHT = la * htShare;
    var lh2 = lh * (1 - htShare), la2 = la * (1 - htShare);
    var htStates = { H: 0, D: 0, A: 0 };
    var shStates = { H: 0, D: 0, A: 0 };
    var htft = { HH: 0, HD: 0, HA: 0, DH: 0, DD: 0, DA: 0, AH: 0, AD: 0, AA: 0 };
    var htMatrix = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    var shMatrix = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var i1 = 0; i1 <= 4; i1++) {
      for (var j1 = 0; j1 <= 4; j1++) {
        var ph1 = poissonPMF(lhHT, i1) * poissonPMF(laHT, j1);
        if (i1 > j1) htStates.H += ph1;
        else if (i1 === j1) htStates.D += ph1;
        else htStates.A += ph1;

        var ps2 = poissonPMF(lh2, i1) * poissonPMF(la2, j1);
        if (i1 > j1) shStates.H += ps2;
        else if (i1 === j1) shStates.D += ps2;
        else shStates.A += ps2;
      }
    }
    var htSum = htStates.H + htStates.D + htStates.A;
    var shSum = shStates.H + shStates.D + shStates.A;
    htStates.H /= htSum; htStates.D /= htSum; htStates.A /= htSum;
    shStates.H /= shSum; shStates.D /= shSum; shStates.A /= shSum;
    // Joint 1H / FT simulation analytically up to 3-3 per half (fast, exact)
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

    // Supporting match stats
    var possH = Math.max(28, Math.min(72, h.poss + (50 - a.poss) * 0.55 + (neutral ? 0 : 2.1)));
    var sotH = Math.max(1.8, lh * 2.15 + h.sot * 0.28);
    var sotA = Math.max(1.4, la * 2.15 + a.sot * 0.28);
    var cornersH = Math.max(2.0, h.corners * 0.65 + possH * 0.045);
    var cornersA = Math.max(1.8, a.corners * 0.65 + (100 - possH) * 0.045);
    var cardsH = Math.max(0.8, h.cards * 0.8 + (a.elo > h.elo ? 0.2 : -0.1));
    var cardsA = Math.max(0.9, a.cards * 0.85 + (neutral ? 0 : 0.22));

    var maxProb = Math.max(pHome, pDraw, pAway);
    var favSide = pHome >= pAway && pHome >= pDraw ? "home" : (pAway >= pHome && pAway >= pDraw ? "away" : "draw");
    var pickLabel = favSide === "home" ? h.name + " Win" : (favSide === "away" ? a.name + " Win" : "Draw");
    var confLabel = maxProb >= 0.65 ? "High" : (maxProb >= 0.50 ? "Medium" : "Coin Flip");

    // 6x6 sub-matrix for heatmap
    var heat6 = [];
    for (var rx = 0; rx <= 5; rx++) {
      var hr = [];
      for (var ry = 0; ry <= 5; ry++) hr.push(matrix[rx][ry]);
      heat6.push(hr);
    }

    return {
      homeCode: homeCode,
      awayCode: awayCode,
      comp: comp,
      neutral: neutral,
      lh: lh,
      la: la,
      pHome: pHome,
      pDraw: pDraw,
      pAway: pAway,
      doubleChance: {
        hd: homePlus05,
        ad: awayPlus05,
        ha: pHome + pAway,
      },
      btts: bttsYes,
      bttsNo: 1 - bttsYes,
      overs: {
        o15: over15, u15: 1 - over15,
        o25: over25, u25: 1 - over25,
        o35: over35, u35: 1 - over35,
        o45: over45, u45: 1 - over45,
      },
      cleanSheets: { home: homeClean, away: awayClean },
      winToNil: { home: winToNilH, away: winToNilA },
      asianHandicap: {
        homeMinus15: homeMinus15,
        awayMinus15: awayMinus15,
      },
      hGoalDist: hGoalDist,
      aGoalDist: aGoalDist,
      htft: htft,
      heat6: heat6,
      scorelines: scorelines.slice(0, 6),
      topScore: scorelines[0],
      stats: {
        possH: possH, possA: 100 - possH,
        sotH: sotH, sotA: sotA,
        cornersH: cornersH, cornersA: cornersA,
        cardsH: cardsH, cardsA: cardsA,
        totalGoalsExp: lh + la,
        eloDiff: h.elo - a.elo,
      },
      favSide: favSide,
      pickLabel: pickLabel,
      confidence: maxProb,
      confLabel: confLabel,
      isUpsetAlert: (favSide === "away" && pAway >= 0.40 && !neutral && a.elo < h.elo + 80) || (h.elo - a.elo > 130 && pHome < 0.56),
    };
  }

  // Analytical Expected Final Table (using overrides where user set custom scores)
  function computeAnalyticalTable(comp, overrides) {
    overrides = overrides || {};
    var base = DATA.standings[comp] || [];
    var map = {};
    base.forEach(function (row) {
      map[row.code] = {
        code: row.code,
        basePts: row.pts,
        p: row.p, w: row.w, d: row.d, l: row.l,
        gf: row.gf, ga: row.ga, pts: row.pts,
        xPtsRem: 0, xGfRem: 0, xGaRem: 0, remGames: 0,
      };
    });

    var compFixtures = DATA.fixtures.filter(function (f) { return f.comp === comp; });
    compFixtures.forEach(function (fx) {
      var hRow = map[fx.home];
      var aRow = map[fx.away];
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
        var pred = predictMatch(fx.home, fx.away, { comp: comp, neutral: Boolean(fx.neutral) });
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
        code: r.code,
        currP: r.p,
        projP: r.p + r.remGames,
        currPts: r.pts,
        projPts: projPts,
        projGf: projGf,
        projGa: projGa,
        projGd: projGf - projGa,
        baseRank: 0,
        remGames: r.remGames,
        xPtsRem: r.xPtsRem,
      };
    });

    // Attach current rank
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

  // Async chunked Monte Carlo simulator (keeps UI responsive!)
  function runMonteCarloAsync(comp, runs, overrides, onProgress, onDone) {
    overrides = overrides || {};
    var base = DATA.standings[comp] || [];
    var nTeams = base.length;
    var idxByCode = {};
    base.forEach(function (r, i) { idxByCode[r.code] = i; });

    var basePts = base.map(function (r) { return r.pts; });
    var baseGf = base.map(function (r) { return r.gf; });
    var baseGa = base.map(function (r) { return r.ga; });

    var compFixtures = DATA.fixtures.filter(function (f) { return f.comp === comp; });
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
        var pred = predictMatch(fx.home, fx.away, { comp: comp, neutral: Boolean(fx.neutral) });
        simFixtures.push({ hi: hi, ai: ai, lh: pred.lh, la: pred.la });
      }
    });

    var stats = base.map(function (r) {
      return {
        code: r.code,
        sumPts: 0, sumGd: 0,
        title: 0, top4: 0, top6: 0, top8: 0, top24: 0, bottom3: 0,
        minPts: 999, maxPts: 0,
      };
    });

    var done = 0;
    var chunk = Math.max(20, Math.floor(runs / 25));

    function step() {
      var target = Math.min(runs, done + chunk);
      for (var s = done; s < target; s++) {
        var pts = basePts.slice();
        var gf = baseGf.slice();
        var ga = baseGa.slice();

        for (var k = 0; k < simFixtures.length; k++) {
          var sf = simFixtures[k];
          var gh = samplePoisson(sf.lh);
          var gaG = samplePoisson(sf.la);
          gf[sf.hi] += gh; ga[sf.hi] += gaG;
          gf[sf.ai] += gaG; ga[sf.ai] += gh;
          if (gh > gaG) pts[sf.hi] += 3;
          else if (gh < gaG) pts[sf.ai] += 3;
          else { pts[sf.hi] += 1; pts[sf.ai] += 1; }
        }

        var order = [];
        for (var i = 0; i < nTeams; i++) {
          order.push({ i: i, pts: pts[i], gd: gf[i] - ga[i], gf: gf[i] });
        }
        order.sort(function (u, v) {
          return (v.pts - u.pts) || (v.gd - u.gd) || (v.gf - u.gf);
        });

        for (var pos = 0; pos < nTeams; pos++) {
          var ti = order[pos].i;
          var st = stats[ti];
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
      if (done < runs) {
        setTimeout(step, 12);
      } else {
        var out = stats.map(function (st) {
          return {
            code: st.code,
            avgPts: st.sumPts / runs,
            avgGd: st.sumGd / runs,
            minPts: st.minPts,
            maxPts: st.maxPts,
            titlePct: (st.title / runs) * 100,
            top4Pct: (st.top4 / runs) * 100,
            top6Pct: (st.top6 / runs) * 100,
            top8Pct: (st.top8 / runs) * 100,
            playoffPct: ((st.top24 - st.top8) / runs) * 100,
            relPct: comp === "UCL" ? ((runs - st.top24) / runs) * 100 : (st.bottom3 / runs) * 100,
          };
        });
        out.sort(function (u, v) { return (v.avgPts - u.avgPts) || (v.avgGd - u.avgGd); });
        onDone(out);
      }
    }
    setTimeout(step, 10);
  }

  // Timezone formatter from IST (UTC+5:30)
  var TZ_OFFSETS = {
    IST: 0,
    GMT: -330,
    CET: -270,
    EST: -630,
  };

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

  // Odds converter
  function formatOdds(prob, fmt) {
    if (!prob || prob <= 0.001) return "-";
    var dec = 1 / prob;
    if (fmt === "fractional") {
      var num = Math.max(0.05, dec - 1);
      var denom = 1;
      if (num < 1) { denom = 100; num = Math.round(num * 100); }
      else { denom = 10; num = Math.round(num * 10); }
      var g = gcd(Math.max(1, num), denom);
      return (num / g) + "/" + (denom / g);
    }
    if (fmt === "american") {
      if (dec >= 2) return "+" + Math.round((dec - 1) * 100);
      return String(Math.round(-100 / (dec - 1)));
    }
    return dec.toFixed(2);
  }

  function gcd(a, b) {
    while (b) { var t = b; b = a % b; a = t; }
    return a;
  }

  // Expected Value and Kelly Criterion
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
      isValue: evPct > 0.5,
    };
  }

  // Fixture Difficulty Rating (1-5) for a team's remaining games
  function getClubRunIn(code) {
    var club = DATA.clubs[code];
    if (!club) return [];
    var fxs = DATA.fixtures.filter(function (f) { return f.home === code || f.away === code; });
    fxs.sort(function (u, v) { return u.date.localeCompare(v.date); });
    return fxs.map(function (f) {
      var isHome = f.home === code;
      var oppCode = isHome ? f.away : f.home;
      var opp = DATA.clubs[oppCode];
      var pred = predictMatch(f.home, f.away, { comp: f.comp, neutral: Boolean(f.neutral) });
      var winP = isHome ? pred.pHome : pred.pAway;
      var fdr = 3;
      if (winP >= 0.68) fdr = 1;
      else if (winP >= 0.54) fdr = 2;
      else if (winP >= 0.39) fdr = 3;
      else if (winP >= 0.26) fdr = 4;
      else fdr = 5;
      return {
        id: f.id,
        comp: f.comp,
        round: f.round,
        date: f.date,
        isHome: isHome,
        oppCode: oppCode,
        oppName: opp.name,
        winProb: winP,
        expPts: winP * 3 + pred.pDraw,
        fdr: fdr,
      };
    });
  }

  window.PitchIQEngine = {
    predictMatch: predictMatch,
    computeAnalyticalTable: computeAnalyticalTable,
    runMonteCarloAsync: runMonteCarloAsync,
    formatKickoff: formatKickoff,
    formatOdds: formatOdds,
    calcValueKelly: calcValueKelly,
    getClubRunIn: getClubRunIn,
    samplePoisson: samplePoisson,
  };
})();
