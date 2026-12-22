/* PitchIQ Continuous Live Sync & Data Feeder Engine (v5) */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var FM = window.PITCHIQ_FOTMOB_DATA;
  var FEED_KEY = "pitchiq_live_feed_v5";

  var LEAGUES = [
    { comp: "PL", espn: "eng.1", name: "Premier League" },
    { comp: "LL", espn: "esp.1", name: "La Liga" },
    { comp: "UCL", espn: "uefa.champions", name: "UEFA Champions League" }
  ];

  // Flexible team name -> PitchIQ club code resolver
  var NAME_ALIASES = {
    "arsenal": "ARS", "man city": "MCI", "manchester city": "MCI", "brighton": "BHA",
    "brighton & hove albion": "BHA", "liverpool": "LIV", "leeds": "LEE", "leeds united": "LEE",
    "brentford": "BRE", "newcastle": "NEW", "newcastle united": "NEW", "hull": "HUL",
    "hull city": "HUL", "chelsea": "CHE", "bournemouth": "BOU", "afc bournemouth": "BOU",
    "aston villa": "AVL", "tottenham": "TOT", "tottenham hotspur": "TOT", "spurs": "TOT",
    "nottingham forest": "NFO", "nottm forest": "NFO", "everton": "EVE", "coventry": "COV",
    "coventry city": "COV", "sunderland": "SUN", "fulham": "FUL", "crystal palace": "CRY",
    "ipswich": "IPS", "ipswich town": "IPS", "man utd": "MUN", "man united": "MUN",
    "manchester united": "MUN", "barcelona": "BAR", "fc barcelona": "BAR", "real madrid": "RMA",
    "atletico madrid": "ATM", "atlético madrid": "ATM", "atlético de madrid": "ATM",
    "real betis": "BET", "betis": "BET", "sevilla": "SEV", "sevilla fc": "SEV",
    "villarreal": "VIL", "villarreal cf": "VIL", "real sociedad": "RSO", "athletic club": "ATH",
    "athletic bilbao": "ATH", "alaves": "ALA", "alavés": "ALA", "deportivo alaves": "ALA",
    "deportivo alavés": "ALA", "espanyol": "ESP", "rcd espanyol": "ESP", "rayo vallecano": "RAY",
    "racing santander": "RAC", "real racing club": "RAC", "deportivo": "DEP",
    "deportivo la coruna": "DEP", "deportivo a coruna": "DEP", "osasuna": "OSA", "ca osasuna": "OSA",
    "valencia": "VAL", "valencia cf": "VAL", "getafe": "GET", "getafe cf": "GET",
    "celta vigo": "CEL", "celta": "CEL", "rc celta de vigo": "CEL", "levante": "LEV",
    "levante ud": "LEV", "elche": "ELC", "elche cf": "ELC", "malaga": "MAL", "málaga": "MAL",
    "malaga cf": "MAL", "psg": "PSG", "paris saint-germain": "PSG", "paris sg": "PSG",
    "como": "COM", "como 1907": "COM", "borussia dortmund": "BVB", "dortmund": "BVB",
    "sporting cp": "SCP", "sporting lisbon": "SCP", "galatasaray": "GAL", "inter": "INT",
    "inter milan": "INT", "internazionale": "INT", "porto": "POR", "fc porto": "POR",
    "club brugge": "BRU", "fenerbahce": "FEN", "fenerbahçe": "FEN", "bayern munich": "BAY",
    "fc bayern munich": "BAY", "bayern": "BAY", "shakhtar": "SHK", "shakhtar donetsk": "SHK",
    "lask": "LAS", "stuttgart": "STU", "vfb stuttgart": "STU", "viking": "VIK", "viking fk": "VIK",
    "napoli": "NAP", "ssc napoli": "NAP", "rb leipzig": "RBL", "leipzig": "RBL",
    "lille": "LIL", "losc lille": "LIL", "bodo/glimt": "BOD", "bodø/glimt": "BOD",
    "fk bodo/glimt": "BOD", "roma": "ROM", "as roma": "ROM", "lens": "LEN", "rc lens": "LEN",
    "psv": "PSV", "psv eindhoven": "PSV", "slavia prague": "SLA", "sk slavia prague": "SLA",
    "aek athens": "AEK", "feyenoord": "FEY", "sabah": "SAB", "sabah fk": "SAB",
    "slovan bratislava": "SLB", "sk slovan bratislava": "SLB"
  };

  function resolveClubCode(nameOrAbbr) {
    if (!nameOrAbbr) return null;
    var raw = String(nameOrAbbr).trim();
    var upper = raw.toUpperCase();
    if (DATA.clubs[upper]) return upper;
    var low = raw.toLowerCase().replace(/f\.?c\.?|a\.?f\.?c\.?|s\.?k\.?|c\.?f\.?/g, "").replace(/\s+/g, " ").trim();
    if (NAME_ALIASES[raw.toLowerCase()]) return NAME_ALIASES[raw.toLowerCase()];
    if (NAME_ALIASES[low]) return NAME_ALIASES[low];
    var keys = Object.keys(DATA.clubs);
    for (var i = 0; i < keys.length; i++) {
      var cn = DATA.clubs[keys[i]].name.toLowerCase();
      if (cn.indexOf(low) >= 0 || low.indexOf(cn) >= 0) return keys[i];
    }
    return null;
  }

  function loadFeedState() {
    try {
      var raw = JSON.parse(localStorage.getItem(FEED_KEY) || "{}");
      return {
        autoIntervalMin: Number(raw.autoIntervalMin || 0),
        autoOnLoad: Boolean(raw.autoOnLoad),
        lastSync: raw.lastSync || "",
        lastSource: raw.lastSource || "Built-in Verified Snapshot (22 Dec 2026)",
        customMatches: Array.isArray(raw.customMatches) ? raw.customMatches : [],
        customPlayers: Array.isArray(raw.customPlayers) ? raw.customPlayers : [],
        logs: Array.isArray(raw.logs) ? raw.logs.slice(0, 20) : []
      };
    } catch (e) {
      return {
        autoIntervalMin: 0,
        autoOnLoad: false,
        lastSync: "",
        lastSource: "Built-in Verified Snapshot (22 Dec 2026)",
        customMatches: [],
        customPlayers: [],
        logs: []
      };
    }
  }

  var feedState = loadFeedState();
  var pollTimer = null;
  var activeTab = "sync";

  function saveFeedState() {
    try {
      localStorage.setItem(FEED_KEY, JSON.stringify({
        autoIntervalMin: feedState.autoIntervalMin,
        autoOnLoad: feedState.autoOnLoad,
        lastSync: feedState.lastSync,
        lastSource: feedState.lastSource,
        customMatches: feedState.customMatches,
        customPlayers: feedState.customPlayers,
        logs: feedState.logs.slice(0, 20)
      }));
    } catch (e) {}
  }

  function addLog(msg) {
    var ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    feedState.logs.unshift("[" + ts + "] " + msg);
    if (feedState.logs.length > 20) feedState.logs.length = 20;
    saveFeedState();
    renderLogBox();
  }

  function defaultZonesForPos(pos) {
    if (pos === "GK") return [{ x: 8, y: 50, sx: 4, sy: 10, w: 1.5, t: "def" }, { x: 16, y: 50, sx: 6, sy: 15, w: 1.0, t: "prog" }];
    if (pos === "DEF") return [{ x: 34, y: 42, sx: 14, sy: 15, w: 1.45, t: "def" }, { x: 52, y: 40, sx: 14, sy: 14, w: 1.2, t: "prog" }, { x: 20, y: 48, sx: 10, sy: 15, w: 1.1, t: "def" }];
    if (pos === "MID") return [{ x: 56, y: 50, sx: 15, sy: 16, w: 1.4, t: "prog" }, { x: 72, y: 48, sx: 12, sy: 15, w: 1.2, t: "attack" }, { x: 40, y: 50, sx: 13, sy: 15, w: 1.0, t: "def" }];
    return [{ x: 85, y: 50, sx: 9, sy: 13, w: 1.5, t: "attack" }, { x: 72, y: 42, sx: 12, sy: 14, w: 1.25, t: "attack" }, { x: 58, y: 50, sx: 11, sy: 13, w: 0.85, t: "prog" }];
  }

  // Normalize any match object (manual, JSON pack, or live API) into full FotMob Match Centre schema
  function normalizeMatch(m) {
    var home = resolveClubCode(m.home) || m.home;
    var away = resolveClubCode(m.away) || m.away;
    if (!DATA.clubs[home] || !DATA.clubs[away]) return null;
    var hc = DATA.clubs[home], ac = DATA.clubs[away];
    var hs = Number(m.hs || 0), as_ = Number(m.as || 0);
    var comp = m.comp || (hc.league === ac.league ? hc.league : "UCL");
    var dt = m.date || new Date().toISOString().slice(0, 10);
    var rnd = Number(m.round || 17);
    var id = m.id || ("live-" + comp.toLowerCase() + "-" + home.toLowerCase() + "-" + away.toLowerCase() + "-" + dt);

    var pH = (m.stats && m.stats.poss) ? Number(m.stats.poss[0]) : Math.max(32, Math.min(70, Math.round(hc.poss + (50 - ac.poss) * 0.5 + 2)));
    var pA = 100 - pH;
    var xgH = (m.stats && m.stats.xg) ? Number(m.stats.xg[0]) : Number(Math.max(0.35, hs * 0.65 + hc.attXG * 0.3).toFixed(2));
    var xgA = (m.stats && m.stats.xg) ? Number(m.stats.xg[1]) : Number(Math.max(0.28, as_ * 0.65 + ac.attXG * 0.3).toFixed(2));
    var shH = (m.stats && m.stats.shots) ? Number(m.stats.shots[0]) : Math.max(hs + 3, Math.round(xgH * 6.5));
    var shA = (m.stats && m.stats.shots) ? Number(m.stats.shots[1]) : Math.max(as_ + 2, Math.round(xgA * 6.5));
    var sotH = (m.stats && m.stats.sot) ? Number(m.stats.sot[0]) : Math.max(hs, Math.min(shH, hs + 2));
    var sotA = (m.stats && m.stats.sot) ? Number(m.stats.sot[1]) : Math.max(as_, Math.min(shA, as_ + 2));

    var winCode = hs > as_ ? home : (as_ > hs ? away : home);
    var motmObj = m.motm || {
      name: (m.motmName || (DATA.clubs[winCode].short + " Standout")),
      playerId: null,
      club: winCode,
      rating: Number(m.motmRating || Math.min(9.3, 7.8 + Math.abs(hs - as_) * 0.3)),
      summary: "Live-fed match result (" + hc.short + " " + hs + "-" + as_ + " " + ac.short + ")"
    };

    var events = Array.isArray(m.events) && m.events.length ? m.events : [];
    if (!events.length && (hs + as_ > 0)) {
      for (var i = 0; i < hs; i++) events.push({ min: (18 + i * 22) + "'", team: "home", type: "goal", player: hc.short + " Scorer", detail: "Synced match goal" });
      for (var j = 0; j < as_; j++) events.push({ min: (29 + j * 22) + "'", team: "away", type: "goal", player: ac.short + " Scorer", detail: "Synced match goal" });
    }
    if (!events.length) {
      events.push({ min: "90'", team: "home", type: "save", player: "Full Time", detail: "Scoreless draw recorded via live feed" });
    }

    var shots = Array.isArray(m.shots) && m.shots.length ? m.shots : events.filter(function (e) { return e.type === "goal"; }).map(function (e, idx) {
      return { x: 86 + (idx % 6), y: 42 + (idx % 5) * 4, xg: 0.38, team: e.team, player: e.player, min: e.min, out: "goal" };
    });

    var momentum = Array.isArray(m.momentum) && m.momentum.length ? m.momentum : (function () {
      var arr = [];
      var bias = (hs - as_) * 8 + (pH - 50) * 0.4;
      for (var k = 0; k < 18; k++) arr.push(Math.max(-36, Math.min(36, Math.round(bias + Math.sin(k * 1.1) * 16))));
      return arr;
    })();

    function simpleXI(code, isHome) {
      var baseR = (isHome ? (hs > as_ ? 7.4 : 6.6) : (as_ > hs ? 7.4 : 6.6));
      var coords = isHome
        ? [["GK",10,50],["RB",28,82],["CB",25,60],["CB",25,40],["LB",28,18],["CM",54,72],["CDM",45,50],["CM",54,28],["RW",76,80],["ST",82,50],["LW",76,20]]
        : [["GK",90,50],["RB",72,18],["CB",75,40],["CB",75,60],["LB",72,82],["CDM",55,50],["CM",46,68],["CM",46,32],["RW",24,22],["ST",18,50],["LW",24,78]];
      return coords.map(function (c, i) {
        return { name: code + " #" + (i + 1), pos: c[0], x: c[1], y: c[2], r: Number((baseR + ((i % 3) * 0.2)).toFixed(1)) };
      });
    }

    return {
      id: id,
      comp: comp,
      round: rnd,
      date: dt,
      venue: m.venue || hc.stadium || "Stadium",
      home: home,
      away: away,
      hs: hs,
      as: as_,
      ht: m.ht || (Math.floor(hs / 2) + " - " + Math.floor(as_ / 2)),
      liveFed: true,
      motm: motmObj,
      stats: {
        poss: [pH, pA],
        xg: [xgH, xgA],
        xgot: (m.stats && m.stats.xgot) || [Number((xgH * 1.05).toFixed(2)), Number((xgA * 1.05).toFixed(2))],
        shots: [shH, shA],
        sot: [sotH, sotA],
        bigChances: (m.stats && m.stats.bigChances) || [Math.max(hs, 1), Math.max(as_, 1)],
        passes: (m.stats && m.stats.passes) || [Math.round(pH * 8.2), Math.round(pA * 8.2)],
        passAcc: (m.stats && m.stats.passAcc) || [Math.round(74 + pH * 0.23), Math.round(74 + pA * 0.23)],
        corners: (m.stats && m.stats.corners) || [Math.max(2, Math.round(pH / 10)), Math.max(2, Math.round(pA / 10))],
        tackles: (m.stats && m.stats.tackles) || [17, 18],
        fouls: (m.stats && m.stats.fouls) || [11, 12],
        saves: (m.stats && m.stats.saves) || [Math.max(0, sotA - as_), Math.max(0, sotH - hs)]
      },
      momentum: momentum,
      events: events,
      shots: shots,
      lineups: m.lineups || { homeForm: "4-3-3", awayForm: "4-3-3", homeXI: simpleXI(home, true), awayXI: simpleXI(away, false) },
      teamZones: m.teamZones || {
        home: [{ x: Math.min(82, 46 + pH * 0.45), y: 48, sx: 16, sy: 18, w: 1.4 }, { x: 76, y: 34, sx: 13, sy: 14, w: 1.15 }],
        away: [{ x: Math.min(82, 46 + pA * 0.45), y: 52, sx: 16, sy: 18, w: 1.4 }, { x: 74, y: 66, sx: 13, sy: 14, w: 1.15 }]
      }
    };
  }

  function normalizePlayer(p) {
    var club = resolveClubCode(p.club) || p.club;
    if (!p.name || !DATA.clubs[club]) return null;
    var pos = p.pos || "MID";
    var id = p.id || ("pl_" + p.name.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    var comp = p.comp || DATA.clubs[club].league || "PL";
    var comps = Array.isArray(p.comps) && p.comps.length ? p.comps : (DATA.clubs[club].inUCL && comp !== "UCL" ? [comp, "UCL"] : [comp]);
    return {
      id: id,
      name: p.name.trim(),
      club: club,
      comp: comp,
      comps: comps,
      pos: pos,
      role: p.role || (pos === "FW" ? "Forward" : pos === "MID" ? "Midfielder" : pos === "DEF" ? "Defender" : "Goalkeeper"),
      num: Number(p.num || 10),
      age: Number(p.age || 25),
      nat: p.nat || "International",
      rating: Number(p.rating || 7.60),
      apps: Number(p.apps || 15),
      mins: Number(p.mins || 1260),
      goals: Number(p.goals || 0),
      npg: Number(p.npg !== undefined ? p.npg : (p.goals || 0)),
      assists: Number(p.assists || 0),
      xg: Number(p.xg || (Number(p.goals || 0) * 0.9)),
      xa: Number(p.xa || (Number(p.assists || 0) * 0.85)),
      shots90: Number(p.shots90 || (pos === "FW" ? 3.2 : pos === "MID" ? 2.1 : 0.8)),
      sot90: Number(p.sot90 || (pos === "FW" ? 1.5 : pos === "MID" ? 0.9 : 0.3)),
      keyPasses90: Number(p.keyPasses90 || 1.8),
      passAcc: Number(p.passAcc || 84.5),
      dribbles90: Number(p.dribbles90 || 1.9),
      defActions90: Number(p.defActions90 || (pos === "DEF" ? 8.2 : 3.6)),
      topSpeed: Number(p.topSpeed || 32.8),
      compBreakdown: p.compBreakdown || ("Live-fed 2026-27 profile (" + comp + ")"),
      radar: Array.isArray(p.radar) && p.radar.length === 6 ? p.radar : [78, 78, 82, 79, pos === "DEF" ? 88 : 60, 82],
      zones: Array.isArray(p.zones) && p.zones.length ? p.zones : defaultZonesForPos(pos),
      liveFed: true
    };
  }

  // Merge a newly completed match into memory, update standings + Elo + upcoming fixtures
  function ingestMatch(rawMatch, applyTableDelta) {
    var norm = normalizeMatch(rawMatch);
    if (!norm) return false;

    // Deduplicate by (comp, home, away, date-within-2-days) or exact id
    var existsIdx = -1;
    for (var i = 0; i < FM.pastMatches.length; i++) {
      var ex = FM.pastMatches[i];
      if (ex.id === norm.id || (ex.comp === norm.comp && ex.home === norm.home && ex.away === norm.away && Math.abs(Date.parse(ex.date) - Date.parse(norm.date)) <= 3 * 86400000)) {
        existsIdx = i;
        break;
      }
    }
    if (existsIdx >= 0) {
      // Update score if previously recorded differently
      FM.pastMatches[existsIdx].hs = norm.hs;
      FM.pastMatches[existsIdx].as = norm.as;
      return false;
    }

    FM.pastMatches.unshift(norm);
    FM.pastMatches.sort(function (a, b) { return b.date.localeCompare(a.date); });

    // Remove matching fixture from remaining upcoming fixtures if present
    var removedFixture = false;
    DATA.fixtures = DATA.fixtures.filter(function (fx) {
      var isSame = fx.comp === norm.comp && fx.home === norm.home && fx.away === norm.away && Math.abs(Date.parse(fx.date) - Date.parse(norm.date)) <= 5 * 86400000;
      if (isSame) removedFixture = true;
      return !isSame;
    });

    // Update standings & Elo if fixture just completed or explicitly requested
    if (applyTableDelta && (removedFixture || applyTableDelta === "force")) {
      var tbl = DATA.standings[norm.comp];
      if (tbl) {
        tbl.forEach(function (r) {
          if (r.code === norm.home) {
            r.p += 1; r.gf += norm.hs; r.ga += norm.as;
            if (norm.hs > norm.as) { r.w += 1; r.pts += 3; }
            else if (norm.hs < norm.as) { r.l += 1; }
            else { r.d += 1; r.pts += 1; }
          } else if (r.code === norm.away) {
            r.p += 1; r.gf += norm.as; r.ga += norm.hs;
            if (norm.as > norm.hs) { r.w += 1; r.pts += 3; }
            else if (norm.as < norm.hs) { r.l += 1; }
            else { r.d += 1; r.pts += 1; }
          }
        });
        tbl.sort(function (u, v) { return (v.pts - u.pts) || ((v.gf - v.ga) - (u.gf - u.ga)) || (v.gf - u.gf); });
      }
      var hC = DATA.clubs[norm.home], aC = DATA.clubs[norm.away];
      if (hC && aC) {
        var delta = norm.hs > norm.as ? 10 : (norm.hs < norm.as ? -12 : 0);
        hC.elo = Math.round(hC.elo + delta);
        aC.elo = Math.round(aC.elo - delta);
        hC.form = (hC.form.slice(1) + (norm.hs > norm.as ? "W" : norm.hs < norm.as ? "L" : "D"));
        aC.form = (aC.form.slice(1) + (norm.as > norm.hs ? "W" : norm.as < norm.hs ? "L" : "D"));
      }
    }
    return true;
  }

  function ingestPlayer(rawPlayer) {
    var norm = normalizePlayer(rawPlayer);
    if (!norm) return false;
    for (var i = 0; i < FM.players.length; i++) {
      if (FM.players[i].id === norm.id || (FM.players[i].name.toLowerCase() === norm.name.toLowerCase() && FM.players[i].club === norm.club)) {
        FM.players[i] = Object.assign({}, FM.players[i], norm);
        return false;
      }
    }
    FM.players.unshift(norm);
    return true;
  }

  function refreshActiveUI() {
    updateStatusBanner();
    var hashView = window.location.hash.replace(/^#\/?/, "") || "matches";
    if (window.PitchIQShared && window.PitchIQShared.setView) {
      window.PitchIQShared.setView(hashView, false);
    }
  }

  function updateStatusBanner() {
    var el = document.getElementById("live-status-summary");
    if (el) {
      el.innerHTML = '<strong>Grounded ' + DATA.asOf + '</strong> &bull; ' +
        Object.keys(DATA.clubs).length + ' Clubs &bull; ' +
        DATA.fixtures.length + ' Upcoming &bull; ' +
        FM.pastMatches.length + ' Past Matches &bull; ' +
        FM.players.length + ' Profiled Players' +
        (feedState.lastSync ? ' &bull; <span style="color:var(--win);">Synced ' + feedState.lastSync + '</span>' : '');
    }
    var remKpi = document.getElementById("kpi-rem-fixtures");
    if (remKpi) remKpi.textContent = String(DATA.fixtures.length);
  }

  // Parse ESPN public scoreboard JSON for a competition
  function parseESPNScoreboard(comp, json) {
    var added = 0;
    var events = (json && json.events) || [];
    events.forEach(function (ev) {
      var c = ev.competitions && ev.competitions[0];
      if (!c) return;
      var statusName = (c.status && c.status.type && c.status.type.name) || "";
      var completed = Boolean(c.status && c.status.type && c.status.type.completed) || statusName === "STATUS_FULL_TIME";
      if (!completed) return;

      var comps = c.competitors || [];
      var homeObj = comps.find(function (x) { return x.homeAway === "home"; });
      var awayObj = comps.find(function (x) { return x.homeAway === "away"; });
      if (!homeObj || !awayObj) return;

      var homeCode = resolveClubCode(homeObj.team && (homeObj.team.displayName || homeObj.team.shortDisplayName || homeObj.team.abbreviation));
      var awayCode = resolveClubCode(awayObj.team && (awayObj.team.displayName || awayObj.team.shortDisplayName || awayObj.team.abbreviation));
      if (!homeCode || !awayCode) return;

      var hs = Number(homeObj.score || 0);
      var as_ = Number(awayObj.score || 0);
      var dt = (ev.date || "").slice(0, 10);

      // Extract goalscorer events if present
      var evs = [];
      (c.details || []).forEach(function (d) {
        if (d.scoringPlay) {
          var ath = (d.athletesInvolved && d.athletesInvolved[0] && d.athletesInvolved[0].displayName) || "Goalscorer";
          var side = (d.team && d.team.id === homeObj.team.id) ? "home" : "away";
          evs.push({ min: (d.clock && d.clock.displayValue) || "45'", team: side, type: "goal", player: ath, detail: (d.type && d.type.text) || "Live synced goal" });
        }
      });

      // Extract possession/shots if present in statistics
      function statVal(obj, name) {
        var arr = obj.statistics || [];
        for (var i = 0; i < arr.length; i++) {
          if (arr[i].name === name) return Number(arr[i].displayValue);
        }
        return null;
      }
      var pH = statVal(homeObj, "possessionPct");
      var shH = statVal(homeObj, "totalShots");
      var shA = statVal(awayObj, "totalShots");
      var sotH = statVal(homeObj, "shotsOnTarget");
      var sotA = statVal(awayObj, "shotsOnTarget");

      var statsPayload = {};
      if (pH) statsPayload.poss = [Math.round(pH), Math.round(100 - pH)];
      if (shH != null && shA != null) statsPayload.shots = [shH, shA];
      if (sotH != null && sotA != null) statsPayload.sot = [sotH, sotA];

      var matchObj = {
        comp: comp,
        round: Number((ev.week && ev.week.number) || 17),
        date: dt,
        venue: (c.venue && c.venue.fullName) || DATA.clubs[homeCode].stadium,
        home: homeCode,
        away: awayCode,
        hs: hs,
        as: as_,
        stats: statsPayload,
        events: evs
      };

      if (ingestMatch(matchObj, true)) {
        feedState.customMatches.unshift(matchObj);
        added++;
      }
    });
    return added;
  }

  function syncLiveNow() {
    var btn = document.getElementById("btn-sync-now");
    var msgEl = document.getElementById("sync-status-line");
    if (btn) { btn.disabled = true; btn.textContent = "Syncing..."; }
    if (msgEl) msgEl.textContent = "Connecting to live football feeds (Premier League, La Liga, Champions League)...";

    // Build 14-day window string YYYYMMDD-YYYYMMDD for ESPN scoreboard
    var now = new Date();
    var past = new Date(now.getTime() - 10 * 86400000);
    function fmtD(d) {
      return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
    }
    var dateRange = fmtD(past) + "-" + fmtD(now);

    // Check if Netlify Function or custom backend URL is available first, fallback to direct public ESPN CORS JSON
    var customBase = "";
    try {
      var st = JSON.parse(localStorage.getItem("pitchiq_state_v3") || "{}");
      customBase = (st.backendUrl || "").trim().replace(/\/$/, "");
    } catch (e) {}

    var tasks = LEAGUES.map(function (lg) {
      var directUrl = "https://site.api.espn.com/apis/site/v2/sports/soccer/" + lg.espn + "/scoreboard?dates=" + dateRange;
      var fnUrl = (location.protocol === "https:" || location.protocol === "http:") ? ("/.netlify/functions/live-sync?league=" + lg.espn + "&dates=" + dateRange) : "";

      var fetchPromise = customBase
        ? fetch(customBase + "/api/live-sync?league=" + lg.espn + "&dates=" + dateRange).then(function (r) { if (!r.ok) throw new Error("backend"); return r.json(); })
            .catch(function () { return fetch(directUrl).then(function (r) { return r.json(); }); })
        : (fnUrl
            ? fetch(fnUrl).then(function (r) { if (!r.ok) throw new Error("fn"); return r.json(); })
                .catch(function () { return fetch(directUrl).then(function (r) { return r.json(); }); })
            : fetch(directUrl).then(function (r) { return r.json(); }));

      return fetchPromise.then(function (json) {
        return { comp: lg.comp, name: lg.name, added: parseESPNScoreboard(lg.comp, json), ok: true };
      }).catch(function () {
        return { comp: lg.comp, name: lg.name, added: 0, ok: false };
      });
    });

    return Promise.all(tasks).then(function (results) {
      var totalAdded = 0, okCount = 0;
      results.forEach(function (r) {
        if (r.ok) okCount++;
        totalAdded += r.added;
      });
      var nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (okCount > 0) {
        DATA.asOf = new Date().toISOString().slice(0, 10);
        feedState.lastSync = nowStr;
        feedState.lastSource = "Live Public Feed (" + okCount + "/3 leagues)";
        saveFeedState();
        addLog("Live sync complete (" + okCount + "/3 leagues reachable): +" + totalAdded + " new finished match(es) ingested.");
        if (msgEl) {
          msgEl.style.color = "var(--win)";
          msgEl.textContent = "Live sync succeeded at " + nowStr + " — " + totalAdded + " new match(es) added. Dataset now holds " + FM.pastMatches.length + " past matches & " + DATA.fixtures.length + " upcoming fixtures.";
        }
        refreshActiveUI();
      } else {
        addLog("Live feed unreachable (offline or blocked by network). Local dataset remains active.");
        if (msgEl) {
          msgEl.style.color = "var(--draw)";
          msgEl.textContent = "Could not reach live endpoints right now (you may be offline). You can still feed matches/players manually or import a JSON pack below.";
        }
      }
      if (btn) { btn.disabled = false; btn.textContent = "Sync Live Data Now"; }
    });
  }

  function applyAutoPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (feedState.autoIntervalMin > 0) {
      pollTimer = setInterval(function () { syncLiveNow(); }, feedState.autoIntervalMin * 60 * 1000);
    }
  }

  function renderLogBox() {
    var box = document.getElementById("sync-log-box");
    if (!box) return;
    box.innerHTML = feedState.logs.length
      ? feedState.logs.map(function (l) { return '<div style="padding:3px 0;border-bottom:1px solid var(--border-soft);">' + l + '</div>'; }).join("")
      : '<div style="color:var(--text-dim);">No sync events yet. Click "Sync Live Data Now" or feed a match/player to begin.</div>';
  }

  function populateFeederDropdowns() {
    var list = Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; }).sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });
    ["feed-m-home", "feed-m-away", "feed-p-club"].forEach(function (id) {
      var sel = document.getElementById(id);
      if (!sel || sel.options.length > 0) return;
      list.forEach(function (cl) {
        var o = document.createElement("option");
        o.value = cl.code;
        o.textContent = cl.name + " (" + cl.code + ")";
        sel.appendChild(o);
      });
      if (id === "feed-m-home") sel.value = "RMA";
      if (id === "feed-m-away") sel.value = "BAR";
      if (id === "feed-p-club") sel.value = "RMA";
    });
  }

  function switchModalTab(tab) {
    activeTab = tab;
    document.querySelectorAll("[data-sync-tab]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-sync-tab") === tab);
    });
    document.querySelectorAll("[data-sync-pane]").forEach(function (p) {
      p.style.display = p.getAttribute("data-sync-pane") === tab ? "block" : "none";
    });
  }

  function openSyncModal() {
    populateFeederDropdowns();
    var intSel = document.getElementById("sync-interval-sel");
    if (intSel) intSel.value = String(feedState.autoIntervalMin);
    var onLoadChk = document.getElementById("sync-onload-chk");
    if (onLoadChk) onLoadChk.checked = feedState.autoOnLoad;
    renderLogBox();
    switchModalTab(activeTab);
    document.getElementById("api-modal").classList.add("open");
  }

  function initLiveSync() {
    // Re-hydrate any saved custom/synced matches & players on boot
    var hydratedM = 0, hydratedP = 0;
    feedState.customMatches.forEach(function (m) { if (ingestMatch(m, true)) hydratedM++; });
    feedState.customPlayers.forEach(function (p) { if (ingestPlayer(p)) hydratedP++; });
    if (hydratedM || hydratedP) {
      updateStatusBanner();
    }

    // Wire modal tabs & controls
    document.querySelectorAll("[data-sync-tab]").forEach(function (b) {
      b.addEventListener("click", function () { switchModalTab(b.getAttribute("data-sync-tab")); });
    });

    var btnSync = document.getElementById("btn-sync-now");
    if (btnSync) btnSync.addEventListener("click", syncLiveNow);

    var intSel = document.getElementById("sync-interval-sel");
    if (intSel) intSel.addEventListener("change", function (e) {
      feedState.autoIntervalMin = Number(e.target.value);
      saveFeedState();
      applyAutoPolling();
      addLog("Auto-refresh interval set to " + (feedState.autoIntervalMin ? ("every " + feedState.autoIntervalMin + " min") : "Off") + ".");
    });

    var onLoadChk = document.getElementById("sync-onload-chk");
    if (onLoadChk) onLoadChk.addEventListener("change", function (e) {
      feedState.autoOnLoad = e.target.checked;
      saveFeedState();
    });

    // Manual Match Feeder submit
    var btnFeedMatch = document.getElementById("btn-feed-match");
    if (btnFeedMatch) btnFeedMatch.addEventListener("click", function () {
      var home = document.getElementById("feed-m-home").value;
      var away = document.getElementById("feed-m-away").value;
      var msg = document.getElementById("feed-m-msg");
      if (home === away) { msg.style.color = "var(--loss)"; msg.textContent = "Home and away clubs must be different."; return; }
      var mObj = {
        comp: document.getElementById("feed-m-comp").value,
        round: Number(document.getElementById("feed-m-round").value || 17),
        date: document.getElementById("feed-m-date").value || new Date().toISOString().slice(0, 10),
        home: home,
        away: away,
        hs: Number(document.getElementById("feed-m-hs").value || 0),
        as: Number(document.getElementById("feed-m-as").value || 0),
        motmName: document.getElementById("feed-m-motm").value.trim(),
        stats: {
          poss: [Number(document.getElementById("feed-m-poss").value || 52), 100 - Number(document.getElementById("feed-m-poss").value || 52)],
          xg: [Number(document.getElementById("feed-m-xgh").value || 1.5), Number(document.getElementById("feed-m-xga").value || 1.1)]
        }
      };
      var ok = ingestMatch(mObj, "force");
      feedState.customMatches.unshift(mObj);
      saveFeedState();
      addLog("Fed match: " + home + " " + mObj.hs + "-" + mObj.as + " " + away + " (" + mObj.comp + "). Standings & Elo updated.");
      msg.style.color = "var(--win)";
      msg.textContent = ok ? "Match added! Past Match Analysis, Standings & Elo ratings have been updated." : "Existing match score updated!";
      refreshActiveUI();
    });

    // Manual Player Feeder submit
    var btnFeedPlayer = document.getElementById("btn-feed-player");
    if (btnFeedPlayer) btnFeedPlayer.addEventListener("click", function () {
      var name = document.getElementById("feed-p-name").value.trim();
      var msg = document.getElementById("feed-p-msg");
      if (!name) { msg.style.color = "var(--loss)"; msg.textContent = "Please enter a player name."; return; }
      var pObj = {
        name: name,
        club: document.getElementById("feed-p-club").value,
        pos: document.getElementById("feed-p-pos").value,
        num: Number(document.getElementById("feed-p-num").value || 10),
        rating: Number(document.getElementById("feed-p-rating").value || 7.8),
        goals: Number(document.getElementById("feed-p-goals").value || 0),
        assists: Number(document.getElementById("feed-p-assists").value || 0),
        xg: Number(document.getElementById("feed-p-xg").value || 0),
        passAcc: Number(document.getElementById("feed-p-pass").value || 85)
      };
      ingestPlayer(pObj);
      feedState.customPlayers.unshift(pObj);
      saveFeedState();
      addLog("Fed player profile: " + pObj.name + " (" + pObj.club + " - " + pObj.pos + ").");
      msg.style.color = "var(--win)";
      msg.textContent = pObj.name + " added to Player Stats & Thermal Heatmaps!";
      refreshActiveUI();
    });

    // Bulk JSON Import
    var btnImp = document.getElementById("btn-import-json");
    if (btnImp) btnImp.addEventListener("click", function () {
      var raw = document.getElementById("bulk-json-inp").value.trim();
      var msg = document.getElementById("bulk-json-msg");
      if (!raw) { msg.style.color = "var(--loss)"; msg.textContent = "Paste valid JSON containing pastMatches and/or players arrays."; return; }
      try {
        var pack = JSON.parse(raw);
        var mc = 0, pc = 0;
        (pack.pastMatches || []).forEach(function (m) { if (ingestMatch(m, "force")) { feedState.customMatches.unshift(m); mc++; } });
        (pack.players || []).forEach(function (p) { ingestPlayer(p); feedState.customPlayers.unshift(p); pc++; });
        saveFeedState();
        addLog("Imported JSON pack: +" + mc + " match(es), +" + pc + " player(s).");
        msg.style.color = "var(--win)";
        msg.textContent = "Imported " + mc + " match(es) and " + pc + " player(s) successfully!";
        refreshActiveUI();
      } catch (err) {
        msg.style.color = "var(--loss)";
        msg.textContent = "Invalid JSON: " + err.message;
      }
    });

    // Export Live Snapshot JSON
    var btnExp = document.getElementById("btn-export-snapshot");
    if (btnExp) btnExp.addEventListener("click", function () {
      var snap = { asOf: DATA.asOf, pastMatches: FM.pastMatches, players: FM.players };
      var blob = new Blob([JSON.stringify(snap, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "pitchiq-live-snapshot-" + DATA.asOf + ".json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });

    // Reset Custom Feed
    var btnClr = document.getElementById("btn-reset-feed");
    if (btnClr) btnClr.addEventListener("click", function () {
      localStorage.removeItem(FEED_KEY);
      window.location.reload();
    });

    // Start polling & optional initial sync
    applyAutoPolling();
    updateStatusBanner();
    if (feedState.autoOnLoad) {
      setTimeout(syncLiveNow, 900);
    }
  }

  document.addEventListener("DOMContentLoaded", initLiveSync);

  window.PitchIQLiveSync = {
    openModal: openSyncModal,
    syncNow: syncLiveNow,
    ingestMatch: ingestMatch,
    ingestPlayer: ingestPlayer,
    updateStatusBanner: updateStatusBanner
  };
})();
