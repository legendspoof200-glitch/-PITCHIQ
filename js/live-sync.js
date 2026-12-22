/* PitchIQ Continuous Live Sync & Data Feeder Engine v6 (Backward + Forward Knockout Scan + Deep Summary Sync) */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var FM = window.PITCHIQ_FOTMOB_DATA;
  var FEED_KEY = "pitchiq_live_feed_v6";

  var LEAGUES = [
    { comp: "PL", espn: "eng.1", name: "Premier League" },
    { comp: "LL", espn: "esp.1", name: "La Liga" },
    { comp: "BL", espn: "ger.1", name: "Bundesliga" },
    { comp: "SA", espn: "ita.1", name: "Serie A" },
    { comp: "L1", espn: "fra.1", name: "Ligue 1" },
    { comp: "UCL", espn: "uefa.champions", name: "UEFA Champions League" },
    { comp: "UEL", espn: "uefa.europa", name: "UEFA Europa League" },
    { comp: "FAC", espn: "eng.fa", name: "FA Cup" },
    { comp: "CDR", espn: "esp.copa_del_rey", name: "Copa del Rey" },
    { comp: "EFL", espn: "eng.league_cup", name: "Carabao Cup" },
    { comp: "DFB", espn: "ger.dfb_pokal", name: "DFB-Pokal" },
    { comp: "CIT", espn: "ita.coppa_italia", name: "Coppa Italia" },
    { comp: "CDF", espn: "fra.coupe_de_france", name: "Coupe de France" },
    { comp: "UECL", espn: "uefa.europa.conf", name: "UEFA Conference League" },
    { comp: "SCE", espn: "esp.super_cup", name: "Supercopa de España" }
  ];

  var NAME_ALIASES = {
    "arsenal": "ARS", "man city": "MCI", "manchester city": "MCI", "brighton": "BHA",
    "brighton & hove albion": "BHA", "brighton and hove albion": "BHA",
    "liverpool": "LIV", "leeds": "LEE", "leeds united": "LEE",
    "brentford": "BRE", "newcastle": "NEW", "newcastle united": "NEW", "hull": "HUL",
    "hull city": "HUL", "chelsea": "CHE", "bournemouth": "BOU", "afc bournemouth": "BOU",
    "aston villa": "AVL", "tottenham": "TOT", "tottenham hotspur": "TOT", "spurs": "TOT",
    "nottingham forest": "NFO", "nottm forest": "NFO", "everton": "EVE", "coventry": "COV",
    "coventry city": "COV", "sunderland": "SUN", "fulham": "FUL", "crystal palace": "CRY",
    "ipswich": "IPS", "ipswich town": "IPS", "man utd": "MUN", "man united": "MUN",
    "manchester united": "MUN", "barcelona": "BAR", "fc barcelona": "BAR", "real madrid": "RMA",
    "atletico madrid": "ATM", "atletico de madrid": "ATM", "real betis": "BET", "betis": "BET",
    "sevilla": "SEV", "sevilla fc": "SEV", "villarreal": "VIL", "villarreal cf": "VIL",
    "real sociedad": "RSO", "athletic club": "ATH", "athletic bilbao": "ATH", "alaves": "ALA",
    "deportivo alaves": "ALA", "espanyol": "ESP", "rcd espanyol": "ESP", "rayo vallecano": "RAY",
    "racing santander": "RAC", "real racing club": "RAC", "deportivo": "DEP",
    "deportivo la coruna": "DEP", "deportivo a coruna": "DEP", "osasuna": "OSA", "ca osasuna": "OSA",
    "valencia": "VAL", "valencia cf": "VAL", "getafe": "GET", "getafe cf": "GET",
    "celta vigo": "CEL", "celta": "CEL", "rc celta de vigo": "CEL", "levante": "LEV",
    "levante ud": "LEV", "elche": "ELC", "elche cf": "ELC", "malaga": "MAL", "malaga cf": "MAL",
    "psg": "PSG", "paris saint-germain": "PSG", "paris sg": "PSG", "como": "COM",
    "como 1907": "COM", "borussia dortmund": "BVB", "dortmund": "BVB",
    "sporting cp": "SCP", "sporting lisbon": "SCP", "galatasaray": "GAL",
    "inter": "INT", "inter milan": "INT", "internazionale": "INT", "porto": "POR",
    "fc porto": "POR", "club brugge": "BRU", "fenerbahce": "FEN", "bayern munich": "BAY",
    "fc bayern munich": "BAY", "bayern": "BAY", "bayern munchen": "BAY", "fc bayern munchen": "BAY", "real betis balompie": "BET", "deportivo a coruna": "DEP", "rc deportivo a coruna": "DEP", "club brugge kv": "BRU", "paris saint germain": "PSG", "shakhtar": "SHK", "shakhtar donetsk": "SHK",
    "lask": "LAS", "stuttgart": "STU", "vfb stuttgart": "STU", "viking": "VIK", "viking fk": "VIK",
    "napoli": "NAP", "ssc napoli": "NAP", "rb leipzig": "RBL", "leipzig": "RBL",
    "lille": "LIL", "losc lille": "LIL", "bodo/glimt": "BOD", "fk bodo/glimt": "BOD",
    "roma": "ROM", "as roma": "ROM", "lens": "LEN", "rc lens": "LEN", "psv": "PSV",
    "psv eindhoven": "PSV", "slavia prague": "SLA", "sk slavia prague": "SLA",
    "aek athens": "AEK", "feyenoord": "FEY", "sabah": "SAB", "sabah fk": "SAB",
    "slovan bratislava": "SLB", "sk slovan bratislava": "SLB", "bayer leverkusen": "B04", "bayer 04 leverkusen": "B04", "eintracht frankfurt": "FRA", "ac milan": "MIL", "milan": "MIL", "juventus": "JUV", "atalanta": "ATA", "as monaco": "MON", "marseille": "OM", "olympique de marseille": "OM", "lyon": "OL", "olympique lyonnais": "OL"
  };

  function foldText(str) {
    var s = String(str || "");
    if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return s.replace(/[øØ]/g, "o").toLowerCase().trim();
  }

  function resolveClubCode(nameOrAbbr) {
    if (!nameOrAbbr) return null;
    var raw = String(nameOrAbbr).trim();
    var upper = raw.toUpperCase();
    if (DATA.clubs[upper]) return upper;
    var low = foldText(raw);
    if (NAME_ALIASES[low]) return NAME_ALIASES[low];
    var clean = low.replace(/\b(f\.?c\.?|a\.?f\.?c\.?|s\.?k\.?|c\.?f\.?|r\.?c\.?d?\.?|c\.?a\.?|u\.?d\.?|s\.?s\.?c\.?|k\.?v\.?)\b/g, "").replace(/\s+/g, " ").trim();
    if (NAME_ALIASES[clean]) return NAME_ALIASES[clean];
    var keys = Object.keys(DATA.clubs);
    for (var i = 0; i < keys.length; i++) {
      var cn = foldText(DATA.clubs[keys[i]].name);
      var cs = foldText(DATA.clubs[keys[i]].short);
      if (cn === low || cs === low || (clean && (cn.indexOf(clean) >= 0 || (cs.length >= 4 && clean.indexOf(cs) >= 0)))) return keys[i];
    }
    return null;
  }

  function toIST(isoStr, fallbackDate) {
    try {
      var dt = new Date(isoStr);
      if (isNaN(dt.getTime())) throw new Error("bad date");
      var ist = new Date(dt.getTime() + 5.5 * 3600000);
      var d = ist.getUTCFullYear() + "-" + String(ist.getUTCMonth() + 1).padStart(2, "0") + "-" + String(ist.getUTCDate()).padStart(2, "0");
      var t = String(ist.getUTCHours()).padStart(2, "0") + ":" + String(ist.getUTCMinutes()).padStart(2, "0");
      return { date: d, timeIST: t };
    } catch (e) {
      return { date: fallbackDate || new Date().toISOString().slice(0, 10), timeIST: "01:30" };
    }
  }

  function inferRound(comp, ev, dateStr) {
    var wn = ev && ev.week && ev.week.number;
    if (comp !== "UCL") return Number(wn || 17);
    if (dateStr >= "2027-05-25") return 13;
    if (dateStr >= "2027-04-22") return 12;
    if (dateStr >= "2027-04-01") return 11;
    if (dateStr >= "2027-03-01") return 10;
    if (dateStr >= "2027-02-05") return 9;
    return Number(wn || 7);
  }

  function inferLeg(comp, rnd, dateStr) {
    if (comp !== "UCL" || rnd < 9) return 0;
    if (rnd === 9) return dateStr <= "2027-02-20" ? 1 : 2;
    if (rnd === 10) return dateStr <= "2027-03-13" ? 1 : 2;
    if (rnd === 11) return dateStr <= "2027-04-10" ? 1 : 2;
    if (rnd === 12) return dateStr <= "2027-05-01" ? 1 : 2;
    return 0;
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
        customUpcoming: Array.isArray(raw.customUpcoming) ? raw.customUpcoming : [],
        customPlayers: Array.isArray(raw.customPlayers) ? raw.customPlayers : [],
        logs: Array.isArray(raw.logs) ? raw.logs.slice(0, 25) : []
      };
    } catch (e) {
      return {
        autoIntervalMin: 0, autoOnLoad: false, lastSync: "",
        lastSource: "Built-in Verified Snapshot (22 Dec 2026)",
        customMatches: [], customUpcoming: [], customPlayers: [], logs: []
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
        customUpcoming: feedState.customUpcoming,
        customPlayers: feedState.customPlayers,
        logs: feedState.logs.slice(0, 25)
      }));
    } catch (e) {}
  }

  function addLog(msg) {
    var ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    feedState.logs.unshift("[" + ts + "] " + msg);
    if (feedState.logs.length > 25) feedState.logs.length = 25;
    saveFeedState();
    renderLogBox();
  }

  function defaultZonesForPos(pos, flank) {
    var yc = (flank === "L") ? 20 : ((flank === "R") ? 80 : 50);
    if (pos === "GK") return [{ x: 8, y: 50, sx: 4, sy: 10, w: 1.5, t: "def" }, { x: 16, y: 50, sx: 6, sy: 15, w: 1.0, t: "prog" }];
    if (pos === "DEF") return [{ x: 34, y: yc, sx: 14, sy: 14, w: 1.45, t: "def" }, { x: 52, y: yc, sx: 14, sy: 13, w: 1.2, t: "prog" }, { x: 20, y: 48, sx: 10, sy: 14, w: 1.1, t: "def" }];
    if (pos === "MID") return [{ x: 56, y: yc, sx: 15, sy: 15, w: 1.4, t: "prog" }, { x: 72, y: yc, sx: 12, sy: 14, w: 1.2, t: "attack" }, { x: 40, y: yc, sx: 13, sy: 14, w: 1.0, t: "def" }];
    return [{ x: 85, y: yc, sx: 9, sy: 13, w: 1.5, t: "attack" }, { x: 72, y: yc, sx: 12, sy: 14, w: 1.25, t: "attack" }, { x: 58, y: yc, sx: 11, sy: 13, w: 0.85, t: "prog" }];
  }

  function parseFormationXI(formation, starters, isHome) {
    var lines = [4, 3, 3];
    if (formation) {
      var parsed = String(formation).match(/\d+/g);
      if (parsed) {
        var nums = parsed.map(Number).filter(function (v) { return v >= 1 && v <= 6; });
        var sum = nums.reduce(function (a, b) { return a + b; }, 0);
        if (sum === 10 && nums.length >= 2 && nums.length <= 5) lines = nums;
      }
    }
    var slots = [{ bucket: "GK", x: isHome ? 10 : 90, y: 50 }];
    lines.forEach(function (cnt, li) {
      var frac = (li + 1) / (lines.length + 0.65);
      var xh = Math.round(18 + frac * 68);
      var x = isHome ? xh : (100 - xh);
      for (var j = 0; j < cnt; j++) {
        var y = cnt === 1 ? 50 : Math.round(16 + (j / (cnt - 1)) * 68);
        if (!isHome) y = 100 - y;
        var b = li === 0 ? "DEF" : (li === lines.length - 1 ? "FW" : "MID");
        slots.push({ bucket: b, x: x, y: y });
      }
    });
    return starters.slice(0, 11).map(function (st, idx) {
      var sl = slots[idx] || { bucket: "MID", x: 50, y: 50 };
      var ath = st.athlete || {};
      var nm = ath.shortName || ath.displayName || ("Player #" + (idx + 1));
      var full = ath.displayName || nm;
      var pos = ((st.position && st.position.abbreviation) || sl.bucket).toUpperCase();
      return {
        name: nm, fullName: full, pos: pos, bucket: idx === 0 ? "GK" : sl.bucket,
        jersey: Number(st.jersey || (idx + 1)) || (idx + 1),
        x: sl.x, y: sl.y, r: 7.0
      };
    });
  }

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
      playerId: null, club: winCode,
      rating: Number(m.motmRating || Math.min(9.3, 7.8 + Math.abs(hs - as_) * 0.3)),
      summary: "Live-fed match result (" + hc.short + " " + hs + "-" + as_ + " " + ac.short + ")"
    };

    var events = Array.isArray(m.events) && m.events.length ? m.events : [];
    if (!events.length && (hs + as_ > 0)) {
      for (var i = 0; i < hs; i++) events.push({ min: (18 + i * 22) + "'", team: "home", type: "goal", player: hc.short + " Scorer", detail: "Synced match goal" });
      for (var j = 0; j < as_; j++) events.push({ min: (29 + j * 22) + "'", team: "away", type: "goal", player: ac.short + " Scorer", detail: "Synced match goal" });
    }
    if (!events.length) events.push({ min: "90'", team: "home", type: "save", player: "Full Time", detail: "Scoreless draw recorded via live feed" });

    var shots = Array.isArray(m.shots) && m.shots.length ? m.shots : events.filter(function (e) { return e.type === "goal"; }).map(function (e, idx) {
      return { x: 86 + (idx % 6), y: 42 + (idx % 5) * 4, xg: 0.36, team: e.team, player: e.player, min: e.min, out: "goal" };
    });

    var momentum = Array.isArray(m.momentum) && m.momentum.length ? m.momentum : (function () {
      var arr = [];
      var bias = (hs - as_) * 8 + (pH - 50) * 0.4;
      for (var k = 0; k < 18; k++) arr.push(Math.max(-36, Math.min(36, Math.round(bias + Math.sin(k * 1.1) * 16))));
      return arr;
    })();

    return {
      id: id, comp: comp, round: rnd, date: dt, venue: m.venue || hc.stadium || "Stadium",
      home: home, away: away, hs: hs, as: as_,
      ht: m.ht || (Math.floor(hs / 2) + " - " + Math.floor(as_ / 2)),
      liveFed: true, syncedDetail: Boolean(m.syncedDetail),
      xgSource: m.xgSource || "estimated", heatmapSource: "tactical-zone-estimate",
      motm: motmObj,
      stats: {
        poss: [pH, pA], xg: [xgH, xgA],
        xgot: (m.stats && m.stats.xgot) || [Number((xgH * 1.05).toFixed(2)), Number((xgA * 1.05).toFixed(2))],
        shots: [shH, shA], sot: [sotH, sotA],
        bigChances: (m.stats && m.stats.bigChances) || [Math.max(hs, 1), Math.max(as_, 1)],
        passes: (m.stats && m.stats.passes) || [Math.round(pH * 8.2), Math.round(pA * 8.2)],
        passAcc: (m.stats && m.stats.passAcc) || [Math.round(74 + pH * 0.23), Math.round(74 + pA * 0.23)],
        corners: (m.stats && m.stats.corners) || [Math.max(2, Math.round(pH / 10)), Math.max(2, Math.round(pA / 10))],
        tackles: (m.stats && m.stats.tackles) || [17, 18],
        fouls: (m.stats && m.stats.fouls) || [11, 12],
        saves: (m.stats && m.stats.saves) || [Math.max(0, sotA - as_), Math.max(0, sotH - hs)]
      },
      momentum: momentum, events: events, shots: shots,
      lineups: m.lineups || { homeForm: "4-3-3", awayForm: "4-3-3", homeXI: [], awayXI: [] },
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
    var id = p.id || ("pl_" + foldText(p.name).replace(/[^a-z0-9]+/g, "_"));
    var comp = p.comp || DATA.clubs[club].league || "PL";
    var comps = Array.isArray(p.comps) && p.comps.length ? p.comps : (DATA.clubs[club].inUCL && comp !== "UCL" ? [comp, "UCL"] : [comp]);
    return {
      id: id, name: p.name.trim(), club: club, comp: comp, comps: comps,
      pos: pos, role: p.role || pos, num: Number(p.num || 10), age: Number(p.age || 25),
      nat: p.nat || "International", rating: Number(p.rating || 7.5),
      apps: Number(p.apps || 1), mins: Number(p.mins || 85),
      goals: Number(p.goals || 0), npg: Number(p.npg !== undefined ? p.npg : (p.goals || 0)),
      assists: Number(p.assists || 0),
      xg: Number(p.xg || (Number(p.goals || 0) * 0.85)),
      xa: Number(p.xa || (Number(p.assists || 0) * 0.8)),
      shots90: Number(p.shots90 || (pos === "FW" ? 3.0 : 1.9)),
      sot90: Number(p.sot90 || (pos === "FW" ? 1.4 : 0.8)),
      keyPasses90: Number(p.keyPasses90 || 1.6), passAcc: Number(p.passAcc || 84.5),
      dribbles90: Number(p.dribbles90 || 1.9), defActions90: Number(p.defActions90 || (pos === "DEF" ? 8.0 : 3.5)),
      topSpeed: Number(p.topSpeed || 32.8),
      compBreakdown: p.compBreakdown || ("Live-fed 2026-27 profile (" + comp + ")"),
      radar: Array.isArray(p.radar) && p.radar.length === 6 ? p.radar : [78, 78, 82, 79, pos === "DEF" ? 88 : 60, 82],
      zones: Array.isArray(p.zones) && p.zones.length ? p.zones : defaultZonesForPos(pos, p.flank),
      heatmapSource: "tactical-zone-estimate", liveFed: true
    };
  }

  function ingestUpcoming(fx) {
    var home = resolveClubCode(fx.home) || fx.home;
    var away = resolveClubCode(fx.away) || fx.away;
    if (!DATA.clubs[home] || !DATA.clubs[away]) return false;
    var comp = fx.comp || "UCL";
    var dt = fx.date;
    for (var i = 0; i < DATA.fixtures.length; i++) {
      var ex = DATA.fixtures[i];
      if (ex.comp === comp && ex.home === home && ex.away === away && ex.date.slice(0, 7) === dt.slice(0, 7)) {
        if (ex.date !== dt || ex.timeIST !== fx.timeIST) {
          ex.date = dt; ex.timeIST = fx.timeIST; ex.venue = fx.venue || ex.venue; ex.provisional = 0;
        }
        return false;
      }
    }
    DATA.fixtures.push({
      id: fx.id || (comp.toLowerCase() + "-auto-" + home.toLowerCase() + "-" + away.toLowerCase() + "-" + dt.replace(/-/g, "")),
      comp: comp, round: Number(fx.round || 9), date: dt, timeIST: fx.timeIST || "01:30",
      home: home, away: away, venue: fx.venue || DATA.clubs[home].stadium,
      provisional: 0, neutral: Number(fx.neutral || 0), knockout: Number(fx.knockout || 0), leg: Number(fx.leg || 0)
    });
    DATA.fixtures.sort(function (u, v) { return (u.date + u.timeIST).localeCompare(v.date + v.timeIST); });
    return true;
  }

  function ingestMatch(rawMatch, applyTableDelta) {
    var norm = normalizeMatch(rawMatch);
    if (!norm) return false;

    for (var i = 0; i < FM.pastMatches.length; i++) {
      var ex = FM.pastMatches[i];
      if (ex.id === norm.id || (ex.comp === norm.comp && ex.home === norm.home && ex.away === norm.away && Math.abs(Date.parse(ex.date) - Date.parse(norm.date)) <= 3 * 86400000)) {
        FM.pastMatches[i].hs = norm.hs;
        FM.pastMatches[i].as = norm.as;
        if (norm.syncedDetail && !ex.syncedDetail) {
          FM.pastMatches[i].stats = norm.stats;
          FM.pastMatches[i].events = norm.events;
          FM.pastMatches[i].lineups = norm.lineups;
          FM.pastMatches[i].shots = norm.shots;
          FM.pastMatches[i].syncedDetail = true;
        }
        return false;
      }
    }

    FM.pastMatches.unshift(norm);
    FM.pastMatches.sort(function (a, b) { return b.date.localeCompare(a.date); });

    var removedFixture = false;
    DATA.fixtures = DATA.fixtures.filter(function (fx) {
      var isSame = fx.comp === norm.comp && fx.home === norm.home && fx.away === norm.away && Math.abs(Date.parse(fx.date) - Date.parse(norm.date)) <= 5 * 86400000;
      if (isSame) removedFixture = true;
      return !isSame;
    });

    if (applyTableDelta && (removedFixture || applyTableDelta === "force") && (norm.comp !== "UCL" || norm.round <= 8)) {
      var tbl = DATA.standings[norm.comp];
      if (tbl) {
        tbl.forEach(function (r) {
          if (r.code === norm.home) {
            r.p += 1; r.gf += norm.hs; r.ga += norm.as;
            if (norm.hs > norm.as) { r.w += 1; r.pts += 3; } else if (norm.hs < norm.as) r.l += 1; else { r.d += 1; r.pts += 1; }
          } else if (r.code === norm.away) {
            r.p += 1; r.gf += norm.as; r.ga += norm.hs;
            if (norm.as > norm.hs) { r.w += 1; r.pts += 3; } else if (norm.as < norm.hs) r.l += 1; else { r.d += 1; r.pts += 1; }
          }
        });
        tbl.sort(function (u, v) { return (v.pts - u.pts) || ((v.gf - v.ga) - (u.gf - u.ga)) || (v.gf - u.gf); });
      }
      var hC = DATA.clubs[norm.home], aC = DATA.clubs[norm.away];
      if (hC && aC) {
        var delta = norm.hs > norm.as ? 12 : (norm.hs < norm.as ? -12 : 0);
        hC.elo = Math.round(hC.elo + delta);
        aC.elo = Math.round(aC.elo - delta);
        hC.form = hC.form.slice(1) + (norm.hs > norm.as ? "W" : norm.hs < norm.as ? "L" : "D");
        aC.form = aC.form.slice(1) + (norm.as > norm.hs ? "W" : norm.as < norm.hs ? "L" : "D");
      }
    }

    if (window.PitchIQEngine && window.PitchIQEngine.invalidateCache) window.PitchIQEngine.invalidateCache();
    if (window.PitchIQV7 && window.PitchIQV7.autoGradeJournal) window.PitchIQV7.autoGradeJournal();
    if (window.PitchIQV8) { window.PitchIQV8.invalidateFatigue(); window.PitchIQV8.renderAlertsPopover(); }
    if (window.PitchIQV9 && window.PitchIQV9.refreshActiveDrawer) window.PitchIQV9.refreshActiveDrawer();
    return true;
  }

  function ingestPlayer(rawPlayer) {
    var norm = normalizePlayer(rawPlayer);
    if (!norm) return false;
    for (var i = 0; i < FM.players.length; i++) {
      if (FM.players[i].id === norm.id || (foldText(FM.players[i].name) === foldText(norm.name) && FM.players[i].club === norm.club)) {
        FM.players[i] = Object.assign({}, FM.players[i], norm);
        return false;
      }
    }
    FM.players.unshift(norm);
    return true;
  }

  function refreshActiveUI() {
    if (window.PitchIQEngine && window.PitchIQEngine.invalidateCache) window.PitchIQEngine.invalidateCache();
    if (window.PitchIQV7 && window.PitchIQV7.autoGradeJournal) window.PitchIQV7.autoGradeJournal();
    if (window.PitchIQV8) { window.PitchIQV8.invalidateFatigue(); window.PitchIQV8.renderAlertsPopover(); }
    if (window.PitchIQV9 && window.PitchIQV9.refreshActiveDrawer) window.PitchIQV9.refreshActiveDrawer();
    updateStatusBanner();
    var hashView = window.location.hash.replace(/^#\/?/, "") || "matches";
    if (window.PitchIQShared && window.PitchIQShared.setView) window.PitchIQShared.setView(hashView, false);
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

  function fetchFeedJson(espnLeague, paramsQuery) {
    var directUrl = "https://site.api.espn.com/apis/site/v2/sports/soccer/" + espnLeague + "/" + paramsQuery;
    var fnQs = paramsQuery.indexOf("summary?") === 0
      ? ("league=" + espnLeague + "&" + paramsQuery.replace("summary?", ""))
      : ("league=" + espnLeague + "&" + paramsQuery.replace("scoreboard?", ""));
    var fnUrl = (location.protocol === "https:" || location.protocol === "http:") ? ("/.netlify/functions/live-sync?" + fnQs) : "";

    var customBase = "";
    try {
      var st = JSON.parse(localStorage.getItem("pitchiq_state_v3") || "{}");
      customBase = (st.backendUrl || "").trim().replace(/\/$/, "");
    } catch (e) {}

    if (customBase) {
      return fetch(customBase + "/api/live-sync?" + fnQs).then(function (r) { if (!r.ok) throw new Error("proxy"); return r.json(); })
        .catch(function () { return fetch(directUrl).then(function (r) { return r.json(); }); });
    }
    if (fnUrl) {
      return fetch(fnUrl).then(function (r) { if (!r.ok) throw new Error("fn"); return r.json(); })
        .catch(function () { return fetch(directUrl).then(function (r) { return r.json(); }); });
    }
    return fetch(directUrl).then(function (r) { return r.json(); });
  }

  function enrichMatchSummary(espnSlug, eventId, homeCode, awayCode, hs, as_) {
    return fetchFeedJson(espnSlug, "summary?event=" + eventId).then(function (sum) {
      var evs = [], shots = [], gMap = {};
      (sum.keyEvents || []).forEach(function (ke) {
        var tp = ((ke.type && ke.type.text) || "").toLowerCase();
        var mn = ((ke.clock && ke.clock.displayValue) || "45'");
        var tCode = resolveClubCode(ke.team && ke.team.displayName);
        var side = tCode === homeCode ? "home" : (tCode === awayCode ? "away" : "home");
        var pName = (ke.participants && ke.participants[0] && ke.participants[0].athlete && ke.participants[0].athlete.displayName) || ke.shortText || "Event";
        if (tp.indexOf("goal") >= 0 || ke.scoringPlay) {
          evs.push({ min: mn, team: side, type: "goal", player: pName, detail: (ke.text || ke.shortText || "Goal").slice(0, 90) });
          gMap[foldText(pName)] = (gMap[foldText(pName)] || 0) + 1;
          shots.push({ x: 88, y: 40 + (shots.length % 5) * 6, xg: tp.indexOf("penalty") >= 0 ? 0.78 : 0.34, team: side, player: pName, min: mn, out: "goal" });
        } else if (tp.indexOf("card") >= 0) {
          evs.push({ min: mn, team: side, type: "card", player: pName, detail: tp.indexOf("red") >= 0 ? "Red card" : "Yellow card" });
        }
      });

      var hForm = "4-3-3", aForm = "4-3-3", hXI = [], aXI = [];
      (sum.rosters || []).forEach(function (ro) {
        var isH = (ro.homeAway === "home") || (resolveClubCode(ro.team && ro.team.displayName) === homeCode);
        var starters = (ro.roster || []).filter(function (p) { return p.starter; });
        var parsed = parseFormationXI(ro.formation || "4-3-3", starters, isH);
        parsed.forEach(function (pl) {
          var nm = foldText(pl.fullName);
          var baseR = isH ? (hs > as_ ? 7.0 : (hs === as_ ? 6.5 : 6.1)) : (as_ > hs ? 7.0 : (hs === as_ ? 6.5 : 6.1));
          pl.r = Number(Math.min(9.6, Math.max(5.0, baseR + (gMap[nm] || 0) * 0.9)).toFixed(1));
        });
        if (isH) { hForm = ro.formation || "4-3-3"; hXI = parsed; }
        else { aForm = ro.formation || "4-3-3"; aXI = parsed; }
      });

      return { events: evs, shots: shots, lineups: { homeForm: hForm, awayForm: aForm, homeXI: hXI, awayXI: aXI }, syncedDetail: true };
    }).catch(function () { return null; });
  }

  function syncLiveNow() {
    var btn = document.getElementById("btn-sync-now");
    var msgEl = document.getElementById("sync-status-line");
    if (btn) { btn.disabled = true; btn.textContent = "Syncing..."; }
    if (msgEl) msgEl.textContent = "Scanning 14 days backward + 60 days forward (results, lineups and UEFA knockout draws)...";

    var now = new Date();
    var past = new Date(now.getTime() - 14 * 86400000);
    var future = new Date(now.getTime() + 60 * 86400000);
    function fmtD(d) {
      return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
    }
    var dateRange = fmtD(past) + "-" + fmtD(future);
    var detailQuota = { left: 6 };

    var tasks = LEAGUES.map(function (lg) {
      return fetchFeedJson(lg.espn, "scoreboard?dates=" + dateRange).then(function (json) {
        var addedPast = 0, addedUp = 0;
        var enrichPromises = [];
        ((json && json.events) || []).forEach(function (ev) {
          var c = ev.competitions && ev.competitions[0];
          if (!c) return;
          var comps = c.competitors || [];
          var hObj = comps.find(function (x) { return x.homeAway === "home"; });
          var aObj = comps.find(function (x) { return x.homeAway === "away"; });
          if (!hObj || !aObj) return;
          var hCode = resolveClubCode(hObj.team && (hObj.team.displayName || hObj.team.shortDisplayName));
          var aCode = resolveClubCode(aObj.team && (aObj.team.displayName || aObj.team.shortDisplayName));
          if (!hCode || !aCode) return;

          var ist = toIST(ev.date, now.toISOString().slice(0, 10));
          var rnd = inferRound(lg.comp, ev, ist.date);
          var leg = inferLeg(lg.comp, rnd, ist.date);
          var completed = Boolean(c.status && c.status.type && c.status.type.completed);
          var venue = (c.venue && c.venue.fullName) || DATA.clubs[hCode].stadium;

          if (completed) {
            var hs = Number(hObj.score || 0), as_ = Number(aObj.score || 0);
            var mObj = { comp: lg.comp, round: rnd, date: ist.date, venue: venue, home: hCode, away: aCode, hs: hs, as: as_ };
            if (ingestMatch(mObj, true)) {
              feedState.customMatches.unshift(mObj);
              addedPast++;
              if (ev.id && detailQuota.left > 0) {
                detailQuota.left--;
                enrichPromises.push(enrichMatchSummary(lg.espn, ev.id, hCode, aCode, hs, as_).then(function (det) {
                  if (det) {
                    mObj.events = det.events; mObj.shots = det.shots; mObj.lineups = det.lineups; mObj.syncedDetail = true;
                    ingestMatch(mObj, false);
                  }
                }));
              }
            }
          } else {
            var fxObj = {
              comp: lg.comp, round: rnd, date: ist.date, timeIST: ist.timeIST,
              home: hCode, away: aCode, venue: venue,
              neutral: (lg.comp === "UCL" && rnd === 13) ? 1 : 0,
              knockout: (lg.comp === "UCL" && rnd >= 9) ? 1 : 0,
              leg: leg
            };
            if (ingestUpcoming(fxObj)) {
              feedState.customUpcoming.push(fxObj);
              addedUp++;
            }
          }
        });
        return Promise.all(enrichPromises).then(function () {
          return { ok: true, addedPast: addedPast, addedUp: addedUp };
        });
      }).catch(function () {
        return { ok: false, addedPast: 0, addedUp: 0 };
      });
    });

    return Promise.all(tasks).then(function (results) {
      var okCount = 0, pTot = 0, uTot = 0;
      results.forEach(function (r) { if (r.ok) okCount++; pTot += r.addedPast; uTot += r.addedUp; });
      var nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (okCount > 0) {
        DATA.asOf = new Date().toISOString().slice(0, 10);
        feedState.lastSync = nowStr;
        feedState.lastSource = "Live Feed v6 (" + okCount + "/3 leagues)";
        saveFeedState();
        addLog("Sync complete (" + okCount + "/3 leagues): +" + pTot + " finished, +" + uTot + " new upcoming fixtures.");
        if (msgEl) {
          msgEl.style.color = "var(--win)";
          msgEl.textContent = "Synced at " + nowStr + " — +" + pTot + " finished match(es), +" + uTot + " upcoming fixture(s). Smart prediction engine re-weighted!";
        }
        refreshActiveUI();
      } else {
        addLog("Live feed unreachable (offline or blocked). Local dataset remains active.");
        if (msgEl) {
          msgEl.style.color = "var(--draw)";
          msgEl.textContent = "Could not reach live feeds right now. You can still feed matches or players manually below.";
        }
      }
      if (btn) { btn.disabled = false; btn.textContent = "Sync Live Data Now"; }
    });
  }

  function applyAutoPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (feedState.autoIntervalMin > 0) pollTimer = setInterval(syncLiveNow, feedState.autoIntervalMin * 60 * 1000);
  }

  function renderLogBox() {
    var box = document.getElementById("sync-log-box");
    if (!box) return;
    box.innerHTML = feedState.logs.length
      ? feedState.logs.map(function (l) { return '<div style="padding:3px 0;border-bottom:1px solid var(--border-soft);">' + l + '</div>'; }).join("")
      : '<div style="color:var(--text-dim);">No sync events yet. Click "Sync Live Data Now" to scan past results and future draws.</div>';
  }

  function populateFeederDropdowns() {
    var list = Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    ["feed-m-home", "feed-m-away", "feed-p-club"].forEach(function (id) {
      var sel = document.getElementById(id);
      if (!sel || sel.options.length > 0) return;
      list.forEach(function (cl) {
        var o = document.createElement("option"); o.value = cl.code; o.textContent = cl.name + " (" + cl.code + ")"; sel.appendChild(o);
      });
      if (id === "feed-m-home") sel.value = "RMA";
      if (id === "feed-m-away") sel.value = "BAR";
      if (id === "feed-p-club") sel.value = "RMA";
    });
  }

  function switchModalTab(tab) {
    activeTab = tab;
    document.querySelectorAll("[data-sync-tab]").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-sync-tab") === tab); });
    document.querySelectorAll("[data-sync-pane]").forEach(function (p) { p.style.display = p.getAttribute("data-sync-pane") === tab ? "block" : "none"; });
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
    feedState.customUpcoming.forEach(ingestUpcoming);
    feedState.customMatches.forEach(function (m) { ingestMatch(m, true); });
    feedState.customPlayers.forEach(ingestPlayer);
    if (window.PitchIQEngine && window.PitchIQEngine.invalidateCache) window.PitchIQEngine.invalidateCache();
    if (window.PitchIQV7 && window.PitchIQV7.autoGradeJournal) window.PitchIQV7.autoGradeJournal();
    if (window.PitchIQV8) { window.PitchIQV8.invalidateFatigue(); window.PitchIQV8.renderAlertsPopover(); }
    if (window.PitchIQV9 && window.PitchIQV9.refreshActiveDrawer) window.PitchIQV9.refreshActiveDrawer();

    document.querySelectorAll("[data-sync-tab]").forEach(function (b) {
      b.addEventListener("click", function () { switchModalTab(b.getAttribute("data-sync-tab")); });
    });
    var btnSync = document.getElementById("btn-sync-now");
    if (btnSync) btnSync.addEventListener("click", syncLiveNow);
    var intSel = document.getElementById("sync-interval-sel");
    if (intSel) intSel.addEventListener("change", function (e) {
      feedState.autoIntervalMin = Number(e.target.value); saveFeedState(); applyAutoPolling();
      addLog("Auto-refresh interval set to " + (feedState.autoIntervalMin ? ("every " + feedState.autoIntervalMin + " minutes") : "Off") + ".");
    });
    var onLoadChk = document.getElementById("sync-onload-chk");
    if (onLoadChk) onLoadChk.addEventListener("change", function (e) { feedState.autoOnLoad = e.target.checked; saveFeedState(); });

    var btnFeedMatch = document.getElementById("btn-feed-match");
    if (btnFeedMatch) btnFeedMatch.addEventListener("click", function () {
      var home = document.getElementById("feed-m-home").value, away = document.getElementById("feed-m-away").value;
      var msg = document.getElementById("feed-m-msg");
      if (home === away) { msg.style.color = "var(--loss)"; msg.textContent = "Home and away clubs must be different."; return; }
      var mObj = {
        comp: document.getElementById("feed-m-comp").value, round: Number(document.getElementById("feed-m-round").value || 17),
        date: document.getElementById("feed-m-date").value || new Date().toISOString().slice(0, 10),
        home: home, away: away, hs: Number(document.getElementById("feed-m-hs").value || 0), as: Number(document.getElementById("feed-m-as").value || 0),
        motmName: document.getElementById("feed-m-motm").value.trim(),
        stats: { poss: [Number(document.getElementById("feed-m-poss").value || 52), 100 - Number(document.getElementById("feed-m-poss").value || 52)], xg: [Number(document.getElementById("feed-m-xgh").value || 1.5), Number(document.getElementById("feed-m-xga").value || 1.1)] }
      };
      var ok = ingestMatch(mObj, "force");
      feedState.customMatches.unshift(mObj); saveFeedState();
      addLog("Fed match: " + home + " " + mObj.hs + "-" + mObj.as + " " + away + ". Model re-weighted.");
      msg.style.color = "var(--win)";
      msg.textContent = ok ? "Match added! Standings, Elo and prediction engine refreshed." : "Existing match score updated!";
      refreshActiveUI();
    });

    var btnFeedPlayer = document.getElementById("btn-feed-player");
    if (btnFeedPlayer) btnFeedPlayer.addEventListener("click", function () {
      var name = document.getElementById("feed-p-name").value.trim();
      var msg = document.getElementById("feed-p-msg");
      if (!name) { msg.style.color = "var(--loss)"; msg.textContent = "Please enter a player name."; return; }
      var pObj = {
        name: name, club: document.getElementById("feed-p-club").value, pos: document.getElementById("feed-p-pos").value,
        num: Number(document.getElementById("feed-p-num").value || 10), rating: Number(document.getElementById("feed-p-rating").value || 7.8),
        goals: Number(document.getElementById("feed-p-goals").value || 0), assists: Number(document.getElementById("feed-p-assists").value || 0),
        xg: Number(document.getElementById("feed-p-xg").value || 0), passAcc: Number(document.getElementById("feed-p-pass").value || 85)
      };
      ingestPlayer(pObj); feedState.customPlayers.unshift(pObj); saveFeedState();
      addLog("Fed player profile: " + pObj.name + " (" + pObj.club + ").");
      msg.style.color = "var(--win)"; msg.textContent = pObj.name + " saved to Player Stats and Thermal Heatmaps!";
      refreshActiveUI();
    });

    var btnImp = document.getElementById("btn-import-json");
    if (btnImp) btnImp.addEventListener("click", function () {
      var raw = document.getElementById("bulk-json-inp").value.trim();
      var msg = document.getElementById("bulk-json-msg");
      if (!raw) { msg.style.color = "var(--loss)"; msg.textContent = "Paste valid JSON with pastMatches, fixtures, and/or players arrays."; return; }
      try {
        var pack = JSON.parse(raw);
        var mc = 0, pc = 0, uc = 0;
        (pack.fixtures || []).forEach(function (fx) { if (ingestUpcoming(fx)) { feedState.customUpcoming.push(fx); uc++; } });
        (pack.pastMatches || []).forEach(function (m) { if (ingestMatch(m, "force")) { feedState.customMatches.unshift(m); mc++; } });
        (pack.players || []).forEach(function (p) { ingestPlayer(p); feedState.customPlayers.unshift(p); pc++; });
        saveFeedState();
        addLog("Imported JSON: +" + mc + " finished, +" + uc + " upcoming, +" + pc + " players.");
        msg.style.color = "var(--win)"; msg.textContent = "Imported " + mc + " finished, " + uc + " upcoming, and " + pc + " players!";
        refreshActiveUI();
      } catch (err) {
        msg.style.color = "var(--loss)"; msg.textContent = "Invalid JSON: " + err.message;
      }
    });

    var btnExp = document.getElementById("btn-export-snapshot");
    if (btnExp) btnExp.addEventListener("click", function () {
      var snap = { asOf: DATA.asOf, fixtures: DATA.fixtures, pastMatches: FM.pastMatches, players: FM.players };
      var blob = new Blob([JSON.stringify(snap, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a"); a.href = url; a.download = "pitchiq-v6-snapshot-" + DATA.asOf + ".json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
    });

    var btnClr = document.getElementById("btn-reset-feed");
    if (btnClr) btnClr.addEventListener("click", function () { localStorage.removeItem(FEED_KEY); window.location.reload(); });

    applyAutoPolling();
    updateStatusBanner();
    if (feedState.autoOnLoad) setTimeout(syncLiveNow, 900);
  }

  document.addEventListener("DOMContentLoaded", initLiveSync);

  window.PitchIQLiveSync = {
    openModal: openSyncModal, syncNow: syncLiveNow,
    ingestMatch: ingestMatch, ingestUpcoming: ingestUpcoming, ingestPlayer: ingestPlayer,
    updateStatusBanner: updateStatusBanner
  };
})();
