/* PitchIQ Website Application Controller */
(function () {
  "use strict";

  var DATA = window.PITCHIQ_DATA;
  var ENG = window.PitchIQEngine;

  var STORAGE_KEY = "pitchiq_state_v3";
  var saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch (e) {
    saved = {};
  }

  var state = {
    view: "matches",
    theme: saved.theme || "obsidian",
    tz: saved.tz || "IST",
    oddsFmt: saved.oddsFmt || "decimal",
    comp: "ALL",
    signal: "ALL",
    quickFilter: "ALL",
    search: "",
    clubFilter: "ALL",
    monthFilter: "ALL",
    roundFilter: "ALL",
    page: 1,
    pageSize: 18,
    selectedFixtureId: DATA.fixtures[0] ? DATA.fixtures[0].id : null,
    inspectorTab: "brief",
    overrides: saved.overrides || {},
    slip: saved.slip || [],
    slipStake: saved.slipStake || 500,
    drawerTab: "slip",
    simComp: "PL",
    simMode: "analytical",
    simRuns: 500,
    mcCache: {},
    selectedClub: "RMA",
    valueFixtureId: DATA.fixtures[0] ? DATA.fixtures[0].id : null,
    valueMarket: "home",
    valueBookOdds: "2.10",
    valueBankroll: "5000",
    valueKellyFrac: "0.25",
    h2hHome: "RMA",
    h2hAway: "BAR",
    h2hNeutral: false,
    h2hHomeInj: 0,
    h2hAwayInj: 0,
    h2hHomeRest: 4,
    h2hAwayRest: 4,
    h2hWeather: "clear",
    h2hTempo: "normal",
    backendUrl: saved.backendUrl || "",
    matchMods: {},
  };

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: state.theme,
        tz: state.tz,
        oddsFmt: state.oddsFmt,
        overrides: state.overrides,
        slip: state.slip,
        slipStake: state.slipStake,
        backendUrl: state.backendUrl,
      }));
    } catch (e) {}
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pct(x, dp) {
    return (x * 100).toFixed(dp === undefined ? 1 : dp) + "%";
  }

  function shieldSVG(code, size) {
    var c = DATA.clubs[code] || { color: "#334155", color2: "#ffffff", code: code };
    var sz = size || 28;
    var bg = c.color || "#334155";
    var fg = c.color2 || "#ffffff";
    // High-contrast label color if bg is bright yellow/white
    var bright = ["#FBE122", "#FFD200", "#FDE100", "#FFCD00", "#F2C94C", "#F5C400", "#8AC3EE", "#F5A12D"];
    var textCol = bright.indexOf(bg.toUpperCase()) >= 0 ? "#0f172a" : "#ffffff";
    return (
      '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 36 36" aria-hidden="true" style="flex-shrink:0">' +
      '<path d="M18 2 L32 7 V17 C32 25.5 25.8 31.4 18 34 C10.2 31.4 4 25.5 4 17 V7 Z" fill="' + bg + '" stroke="' + fg + '" stroke-width="2" stroke-opacity="0.75"/>' +
      '<text x="18" y="21.5" text-anchor="middle" font-size="9.5" font-weight="800" font-family="Inter,Arial,sans-serif" fill="' + textCol + '">' + esc(code) + '</text>' +
      '</svg>'
    );
  }

  function safeClub(code) {
    return (DATA.clubs && DATA.clubs[code]) || { code: code || "?", name: code || "Unknown", short: code || "TBD", league: "PL", color: "#475569", color2: "#ffffff", elo: 1500, form: "", formPts: 0, poss: 50, press: 50, attXG: 1.3, defXG: 1.3, stadium: "TBD" };
  }

  function compName(comp) {
    if (comp === "PL") return "Premier League";
    if (comp === "LL") return "La Liga";
    if (comp === "UCL") return "Champions League";
    return comp;
  }

  function compBadge(comp) {
    if (comp === "PL") return '<span class="tag tag-pl">Premier League</span>';
    if (comp === "LL") return '<span class="tag tag-ll">La Liga</span>';
    if (comp === "UCL") return '<span class="tag tag-ucl">Champions League</span>';
    return '<span class="tag tag-neutral">' + esc(comp) + '</span>';
  }

  function roundLabel(comp, r) {
    return (ENG.formatRoundLabel ? ENG.formatRoundLabel(comp, r) : ("Round " + r));
  }

  function getFixtureById(id) {
    for (var i = 0; i < DATA.fixtures.length; i++) {
      if (DATA.fixtures[i].id === id) return DATA.fixtures[i];
    }
    return DATA.fixtures[0];
  }

  // Hash-based router
  function setView(view, pushHash) {
    var allowed = ["matches", "past", "players", "table", "clubs", "value", "h2h"];
    if (allowed.indexOf(view) < 0) view = "matches";
    state.view = view;
    if (pushHash !== false) {
      window.location.hash = "#/" + view;
    }
    document.querySelectorAll(".view-section").forEach(function (el) {
      el.classList.toggle("active", el.id === "view-" + view);
    });
    document.querySelectorAll(".nav-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-view") === view);
    });
    if (view === "matches") renderMatchesView();
    else if (view === "past" && window.PitchIQFotMob) window.PitchIQFotMob.renderPastView();
    else if (view === "players" && window.PitchIQFotMob) window.PitchIQFotMob.renderPlayersView();
    else if (view === "table") renderTableView();
    else if (view === "clubs") renderClubsView();
    else if (view === "value") renderValueView();
    else if (view === "h2h") renderH2HView();
    if (window.PitchIQV8 && window.PitchIQV8.syncMobileNav) window.PitchIQV8.syncMobileNav(view);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  window.PitchIQShared = {
    esc: esc,
    pct: pct,
    shieldSVG: shieldSVG,
    compBadge: compBadge,
    setView: setView,
    openClub: function (code) { state.selectedClub = code; if (window.PitchIQV8) window.PitchIQV8.setClubSubTab("profile"); setView("clubs"); },
    selectFixture: function (fxId) { state.selectedFixtureId = fxId; setView("matches"); },
    openFixtureById: function (fxId) { state.selectedFixtureId = fxId; renderMatchesList(); renderInspector(); var ins = document.getElementById("match-inspector"); if (ins && window.innerWidth <= 900 && ins.scrollIntoView) ins.scrollIntoView({ behavior: "smooth", block: "start" }); },
    getState: function () { return state; },
    addSlipPick: function (fixtureId, marketKey, label, prob) { toggleSlipPick(fixtureId, marketKey, label, prob); },
    getCurrentFilters: function () {
      return { comp: state.comp, signal: state.signal, club: state.clubFilter, month: state.monthFilter, round: state.roundFilter, search: state.search };
    },
    applyFilterPreset: function (p) {
      state.comp = (p.comp === "PL" || p.comp === "LL" || p.comp === "UCL") ? p.comp : "ALL";
      state.signal = p.signal || "ALL";
      state.clubFilter = p.club || "ALL";
      state.monthFilter = p.month || "ALL";
      state.roundFilter = p.round || "ALL";
      state.search = p.search || "";
      state.page = 1;
      document.querySelectorAll("[data-comp-pill]").forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-comp-pill") === state.comp); });
      document.querySelectorAll("[data-sig-pill]").forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-sig-pill") === state.signal); });
      var fs = document.getElementById("filter-search"); if (fs) fs.value = state.search;
      var fc = document.getElementById("filter-club"); if (fc) fc.value = state.clubFilter;
      var fm = document.getElementById("filter-month"); if (fm) fm.value = state.monthFilter;
      populateMatchFilterOptions();
      var fr = document.getElementById("filter-round"); if (fr) fr.value = state.roundFilter;
      renderMatchesList();
      renderInspector();
    },
    stepFixture: function (dir) {
      var list = getFilteredFixtures();
      if (!list.length) return;
      var cur = list.findIndex(function (f) { return f.id === state.selectedFixtureId; });
      var nextIdx = cur < 0 ? 0 : Math.max(0, Math.min(list.length - 1, cur + dir));
      state.selectedFixtureId = list[nextIdx].id;
      var targetPage = Math.floor(nextIdx / state.pageSize) + 1;
      if (state.page !== targetPage) state.page = targetPage;
      renderMatchesList();
      renderInspector();
    }
  };

  function syncTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    var sel = document.getElementById("theme-select");
    if (sel) sel.value = state.theme;
  }

  function updateSlipBadge() {
    var el = document.getElementById("slip-count");
    if (el) el.textContent = String(state.slip.length);
  }

  // Slip operations
  function toggleSlipPick(fixtureId, marketKey, label, prob) {
    var existing = -1;
    for (var i = 0; i < state.slip.length; i++) {
      if (state.slip[i].fixtureId === fixtureId && state.slip[i].marketKey === marketKey) {
        existing = i;
        break;
      }
    }
    if (existing >= 0) {
      state.slip.splice(existing, 1);
    } else {
      var fx = getFixtureById(fixtureId);
      if (!fx) return;
      state.slip.push({
        fixtureId: fixtureId,
        marketKey: marketKey,
        match: safeClub(fx.home).name + " vs " + safeClub(fx.away).name,
        comp: fx.comp,
        label: label,
        prob: prob,
      });
    }
    persist();
    updateSlipBadge();
    renderSlipDrawer();
  }

  function renderSlipDrawer() {
    var body = document.getElementById("drawer-body");
    var foot = document.getElementById("drawer-foot");
    if (!body || !foot) return;

    document.querySelectorAll("[data-drawer-tab]").forEach(function (t) {
      t.classList.toggle("active", t.getAttribute("data-drawer-tab") === state.drawerTab);
    });

    if (state.drawerTab === "journal" && window.PitchIQV7) {
      var js = window.PitchIQV7.getJournalSummary();
      body.innerHTML =
        '<div class="stat-grid" style="margin-bottom:10px;">' +
          '<div class="stat-box"><span>Settled Picks</span><strong>' + js.won + ' / ' + js.settled + '</strong></div>' +
          '<div class="stat-box"><span>Virtual ROI</span><strong style="color:' + (js.roi >= 0 ? 'var(--win)' : 'var(--loss)') + ';">' + (js.roi >= 0 ? '+' : '') + js.roi.toFixed(1) + '%</strong></div>' +
        '</div>' +
        (js.entries.length ? js.entries.map(function (en) {
          var badge = en.status === "won" ? '<span class="tag tag-override">Won</span>' : (en.status === "lost" ? '<span class="tag tag-neutral">Lost</span>' : '<span class="tag tag-prov">Pending</span>');
          return '<div class="slip-item" style="flex-direction:column;align-items:stretch;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + en.legs.length + '-Leg Pick &bull; &#8377;' + en.stake.toFixed(0) + '</strong>' + badge + '</div>' +
            '<div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">' + esc(en.createdAt) + ' &bull; Fair Odds ' + en.fairOdds.toFixed(2) + (en.status === 'won' ? (' &bull; Payout &#8377;' + en.payout.toFixed(0)) : '') + '</div>' +
            '<div style="font-size:11px;margin-top:4px;">' + en.legs.map(function (l) { return '<div>&bull; ' + esc(l.label) + (l.score ? (' (' + esc(l.score) + ')') : '') + '</div>'; }).join("") + '</div>' +
          '</div>';
        }).join("") : '<div style="color:var(--text-muted);text-align:center;padding:24px 10px;">No logged paper picks yet. Build a slip and click <strong>Log to Journal</strong> to auto-grade results when matches finish.</div>');
      foot.innerHTML = '<button id="clear-jrn-btn" class="btn-ghost" style="width:100%;color:var(--loss);">Clear Journal History</button>';
      var cj = document.getElementById("clear-jrn-btn");
      if (cj) cj.addEventListener("click", function () { window.PitchIQV7.clearJournal(); renderSlipDrawer(); });
      return;
    }

    if (!state.slip.length) {
      body.innerHTML = '<div style="color:var(--text-muted);text-align:center;padding:30px 10px;">Your accumulator slip is empty.<br><br>Click any <strong>1X2</strong> box in the match inspector or generate a <strong>Safe Treble</strong> in the Value Edge tab.</div>';
      foot.innerHTML = "";
      return;
    }

    var combinedProb = 1;
    var html = "";
    state.slip.forEach(function (item, idx) {
      combinedProb *= item.prob;
      html += '<div class="slip-item">' +
        '<div>' +
          '<div style="font-size:11px;color:var(--text-muted);">' + esc(item.match) + '</div>' +
          '<div style="font-weight:700;font-size:13px;">' + esc(item.label) + '</div>' +
          '<div style="font-size:11px;color:var(--win);">' + pct(item.prob) + ' &bull; ' + ENG.formatOdds(item.prob, state.oddsFmt) + '</div>' +
        '</div>' +
        '<button class="mini-btn" data-remove-slip="' + idx + '">Remove</button>' +
      '</div>';
    });
    body.innerHTML = html;

    var fairDec = combinedProb > 0 ? (1 / combinedProb) : 0;
    var potential = fairDec * state.slipStake;
    foot.innerHTML =
      '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;"><span>Combined Probability</span><strong>' + pct(combinedProb, 2) + '</strong></div>' +
      '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:8px;"><span>Fair Model Odds</span><strong>' + ENG.formatOdds(combinedProb, state.oddsFmt) + '</strong></div>' +
      '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">' +
        '<label style="font-size:12px;color:var(--text-muted);white-space:nowrap;">Stake (&#8377;)</label>' +
        '<input id="slip-stake-inp" class="input" type="number" min="10" step="50" value="' + esc(state.slipStake) + '">' +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:10px;"><span>Model Fair Return</span><strong style="color:var(--win);">&#8377;' + potential.toFixed(0) + '</strong></div>' +
      '<div style="display:flex;gap:6px;">' +
        '<button id="clear-slip-btn" class="btn-ghost" style="flex:1;">Clear</button>' +
        '<button id="log-slip-btn" class="btn-win" style="flex:1.2;">Log to Journal</button>' +
        '<button id="close-slip-foot" class="btn-primary" style="flex:0.8;">Done</button>' +
      '</div>';

    body.querySelectorAll("[data-remove-slip]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.slip.splice(Number(b.getAttribute("data-remove-slip")), 1);
        persist();
        updateSlipBadge();
        renderSlipDrawer();
      });
    });
    var stk = document.getElementById("slip-stake-inp");
    if (stk) {
      stk.addEventListener("input", function () {
        state.slipStake = Math.max(0, Number(stk.value || 0));
        persist();
        var potEl = foot.querySelector("strong[style]");
        if (potEl) potEl.innerHTML = "&#8377;" + (fairDec * state.slipStake).toFixed(0);
      });
    }
    var clr = document.getElementById("clear-slip-btn");
    if (clr) clr.addEventListener("click", function () {
      state.slip = []; persist(); updateSlipBadge(); renderSlipDrawer();
    });
    var lg = document.getElementById("log-slip-btn");
    if (lg) lg.addEventListener("click", function () {
      if (window.PitchIQV7) {
        window.PitchIQV7.logSlipToJournal(state.slip, state.slipStake);
        state.slip = []; state.drawerTab = "journal";
        persist(); updateSlipBadge(); renderSlipDrawer();
      }
    });
    var dn = document.getElementById("close-slip-foot");
    if (dn) dn.addEventListener("click", closeDrawer);
  }

  function openDrawer() {
    renderSlipDrawer();
    document.getElementById("drawer-backdrop").classList.add("open");
    document.getElementById("slip-drawer").classList.add("open");
  }

  function closeDrawer() {
    document.getElementById("drawer-backdrop").classList.remove("open");
    document.getElementById("slip-drawer").classList.remove("open");
  }

  // ---------- VIEW 1: MATCHES & PREDICTIONS ----------
  function populateMatchFilterOptions() {
    var clubSel = document.getElementById("filter-club");
    var monthSel = document.getElementById("filter-month");
    if (clubSel && clubSel.options.length <= 1) {
      var list = Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; });
      list.sort(function (a, b) { return a.name.localeCompare(b.name); });
      list.forEach(function (cl) {
        var opt = document.createElement("option");
        opt.value = cl.code;
        opt.textContent = cl.name + " (" + cl.league + ")";
        clubSel.appendChild(opt);
      });
    }
    if (monthSel && monthSel.options.length <= 1) {
      var months = [
        ["2026-12", "December 2026"],
        ["2027-01", "January 2027"],
        ["2027-02", "February 2027"],
        ["2027-03", "March 2027"],
        ["2027-04", "April 2027"],
        ["2027-05", "May 2027"],
      ];
      months.forEach(function (m) {
        var opt = document.createElement("option");
        opt.value = m[0];
        opt.textContent = m[1];
        monthSel.appendChild(opt);
      });
    }
    updateRoundOptions();
  }

  function updateRoundOptions() {
    var rSel = document.getElementById("filter-round");
    if (!rSel) return;
    var rounds = {};
    DATA.fixtures.forEach(function (f) {
      var ok = (state.comp === "ALL" || f.comp === state.comp);
      if (ok) {
        rounds[f.round] = true;
      }
    });
    var keys = Object.keys(rounds).map(Number).sort(function (a, b) { return a - b; });
    var prev = state.roundFilter;
    rSel.innerHTML = '<option value="ALL">All Matchweeks / Days</option>';
    keys.forEach(function (k) {
      var opt = document.createElement("option");
      opt.value = String(k);
      opt.textContent = (state.comp === "UCL" && k >= 9) ? roundLabel(state.comp, k) : ("Round " + k);
      rSel.appendChild(opt);
    });
    rSel.value = keys.indexOf(Number(prev)) >= 0 ? String(prev) : "ALL";
    state.roundFilter = rSel.value;
  }

  function getFilteredFixtures() {
    var q = state.search.trim().toLowerCase();
    var v15 = window.PitchIQV15;
    var pastKeys = v15 && v15.buildPastKeySet ? v15.buildPastKeySet() : {};
    var todayStartMs = v15 && v15.getTodayStart ? v15.getTodayStart().getTime() : 0;
    var _minConfEl = document.getElementById("v12-min-conf");
    var _minConf = _minConfEl ? (Number(_minConfEl.value || 0) / 100) : 0;

    return DATA.fixtures.filter(function (fx) {
      if (!fx) return false;
      if (v15 && v15.isFixtureCompleted && v15.isFixtureCompleted(fx, pastKeys)) return false;
      if (todayStartMs && v15 && v15.parseLocalDate) {
        var fd = v15.parseLocalDate(fx.date);
        if (fd && fd.getTime() < todayStartMs) return false;
      }
      if (state.comp !== "ALL" && fx.comp !== state.comp) return false;
      if (state.clubFilter !== "ALL" && fx.home !== state.clubFilter && fx.away !== state.clubFilter) return false;
      if (state.monthFilter !== "ALL" && fx.date.slice(0, 7) !== state.monthFilter) return false;
      if (state.roundFilter !== "ALL" && String(fx.round) !== state.roundFilter) return false;
      if (q) {
        var hn = safeClub(fx.home).name.toLowerCase();
        var an = safeClub(fx.away).name.toLowerCase();
        var vn = (fx.venue || "").toLowerCase();
        if (hn.indexOf(q) < 0 && an.indexOf(q) < 0 && vn.indexOf(q) < 0 && fx.home.toLowerCase().indexOf(q) < 0 && fx.away.toLowerCase().indexOf(q) < 0) return false;
      }
      var needsPred = (_minConf > 0) || (state.quickFilter !== "ALL") || (state.signal !== "ALL" && state.signal !== "FAV");
      var pred = needsPred ? ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg }) : null;
      if (_minConf > 0 && (!pred || pred.confidence < _minConf)) return false;
      if (state.quickFilter !== "ALL" && v15 && v15.matchesQuickFilter && !v15.matchesQuickFilter(pred, state.quickFilter)) return false;
      if (state.signal !== "ALL") {
        if (state.signal === "HIGH" && (!pred || pred.confidence < 0.62)) return false;
        if (state.signal === "BTTS" && (!pred || pred.btts < 0.56)) return false;
        if (state.signal === "OVER25" && (!pred || pred.overs.o25 < 0.60)) return false;
        if (state.signal === "UPSET" && (!pred || !pred.isUpsetAlert)) return false;
        if (state.signal === "FAV" && window.PitchIQV7 && !window.PitchIQV7.isClubFav(fx.home) && !window.PitchIQV7.isClubFav(fx.away)) return false;
      }
      return true;
    });
  }

  function renderSpotlight() {
    var el = document.getElementById("spotlight-strip");
    if (!el) return;
    // Highlight 4 marquee upcoming games
    var picks = [
      DATA.fixtures.find(function (f) { return f.home === "NEW" && f.away === "MCI"; }),
      DATA.fixtures.find(function (f) { return f.home === "MCI" && f.away === "ARS"; }),
      DATA.fixtures.find(function (f) { return f.home === "INT" && f.away === "LIV"; }),
      DATA.fixtures.find(function (f) { return f.home === "RMA" && f.away === "BAR"; }),
    ].filter(Boolean);

    el.innerHTML = picks.map(function (fx) {
      var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg });
      var ko = ENG.formatKickoff(fx.date, fx.timeIST, state.tz);
      var cName = compName(fx.comp);
      return '<div class="spot-card" data-select-fx="' + esc(fx.id) + '">' +
        '<div class="spot-head"><span>' + esc(cName) + '</span><span>' + esc(ko.dateLabel) + '</span></div>' +
        '<div class="spot-teams">' +
          '<span style="display:flex;align-items:center;gap:5px;">' + shieldSVG(fx.home, 20) + esc(fx.home) + '</span>' +
          '<span class="spot-score">' + esc(pred.topScore.label) + '</span>' +
          '<span style="display:flex;align-items:center;gap:5px;">' + esc(fx.away) + shieldSVG(fx.away, 20) + '</span>' +
        '</div>' +
        '<div style="font-size:10.5px;color:var(--text-muted);margin-top:6px;display:flex;justify-content:space-between;">' +
          '<span>xG ' + pred.lh.toFixed(2) + ' - ' + pred.la.toFixed(2) + '</span>' +
          '<span style="color:var(--win);font-weight:700;">' + pct(pred.confidence, 0) + ' ' + esc(pred.confLabel) + '</span>' +
        '</div>' +
      '</div>';
    }).join("");

    el.querySelectorAll("[data-select-fx]").forEach(function (card) {
      card.addEventListener("click", function () {
        state.selectedFixtureId = card.getAttribute("data-select-fx");
        renderMatchesList();
        renderInspector();
      });
    });
  }

  function renderMatchesList() {
    var listEl = document.getElementById("fixture-list");
    var pagEl = document.getElementById("fixture-pagination");
    var countEl = document.getElementById("match-count-label");
    if (!listEl) return;

    var items = getFilteredFixtures();
    var totalPages = Math.max(1, Math.ceil(items.length / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;
    var start = (state.page - 1) * state.pageSize;
    var slice = items.slice(start, start + state.pageSize);

    if (countEl) countEl.textContent = items.length + " fixtures matching";

    if (!slice.length) {
      listEl.innerHTML = '<div class="card" style="text-align:center;color:var(--text-muted);padding:28px;">No fixtures match your current filters.</div>';
      if (pagEl) pagEl.innerHTML = "";
      return;
    }

    var lastDateHdr = "";
    listEl.innerHTML = slice.map(function (fx) {
      var h = safeClub(fx.home), a = safeClub(fx.away);
      var mods = state.matchMods[fx.id] || {};
      var pred = ENG.predictMatch(fx.home, fx.away, {
        comp: fx.comp,
        round: fx.round,
        knockout: Boolean(fx.knockout),
        leg: fx.leg,
        neutral: mods.neutral !== undefined ? mods.neutral : Boolean(fx.neutral),
        homeInjury: mods.homeInjury || 0,
        awayInjury: mods.awayInjury || 0,
        homeRest: mods.homeRest !== undefined ? mods.homeRest : 4,
        awayRest: mods.awayRest !== undefined ? mods.awayRest : 4,
      });
      var ko = ENG.formatKickoff(fx.date, fx.timeIST, state.tz);
      var ov = state.overrides[fx.id];
      var centerLabel = ov ? (ov.h + " - " + ov.a) : pred.topScore.label;
      var selCls = fx.id === state.selectedFixtureId ? " selected" : "";

      var dateHdrHtml = "";
      if (ko.dateLabel !== lastDateHdr) {
        lastDateHdr = ko.dateLabel;
        dateHdrHtml = '<div class="fx-date-hdr">' + esc(ko.dateLabel) + '</div>';
      }
      var fatH = (window.PitchIQV8 && window.PitchIQV8.computeClubFatigue) ? window.PitchIQV8.computeClubFatigue(fx.home, fx.date) : null;
      var fatA = (window.PitchIQV8 && window.PitchIQV8.computeClubFatigue) ? window.PitchIQV8.computeClubFatigue(fx.away, fx.date) : null;
      var hasFatigue = (fatH && fatH.level === "Red") || (fatA && fatA.level === "Red");
      var inCmp = window.PitchIQV8 && window.PitchIQV8.isInCompare && window.PitchIQV8.isInCompare(fx.id);

      return dateHdrHtml + '<div class="fx-card fx-board' + selCls + '" data-fx-id="' + esc(fx.id) + '">' +
        '<div class="fx-board-left">' +
          compBadge(fx.comp) +
          '<span class="fx-ko-time mono num">' + esc((ko.timeLabel || "").replace(/\s+/g, " ")) + '</span>' +
          '<span class="fx-round-meta">' + esc(roundLabel(fx.comp, fx.round)) + (fx.leg ? (' · L' + fx.leg) : '') + '</span>' +
        '</div>' +
        '<div class="fx-board-center">' +
          '<div class="fx-row">' +
            '<div class="team-cell">' + shieldSVG(fx.home, 24) + '<div class="v15-team-stack"><span class="team-name">' + esc(h.name) + '</span>' + ((window.PitchIQV15 && window.PitchIQV15.buildFormMomentumHTML) ? window.PitchIQV15.buildFormMomentumHTML(h.form, true) : '') + '</div></div>' +
            '<div class="score-pill mono num' + (ov ? ' is-override' : '') + '" title="Projected xG: ' + pred.lh.toFixed(2) + ' – ' + pred.la.toFixed(2) + '">' +
              '<span>' + esc(centerLabel) + '</span>' +
              '<small>' + pred.lh.toFixed(2) + ' – ' + pred.la.toFixed(2) + '</small>' +
            '</div>' +
            '<div class="team-cell away"><div class="v15-team-stack away"><span class="team-name">' + esc(a.name) + '</span>' + ((window.PitchIQV15 && window.PitchIQV15.buildFormMomentumHTML) ? window.PitchIQV15.buildFormMomentumHTML(a.form, true) : '') + '</div>' + shieldSVG(fx.away, 24) + '</div>' +
          '</div>' +
          '<div class="fx-submeta">' +
            '<span class="fx-venue">' + esc(fx.venue) + '</span>' +
            '<span class="fx-mkts mono num">BTTS ' + pct(pred.btts, 0) + ' &middot; O2.5 ' + pct(pred.overs.o25, 0) + '</span>' +
            ((fx.knockout || (fx.comp === "UCL" && fx.round >= 9)) ? '<span class="tag tag-ko">KO</span>' : '') +
            (fx.provisional ? '<span class="tag tag-prov">Prov</span>' : '') +
            (fx.neutral ? '<span class="tag tag-neutral">Neutral</span>' : '') +
            (ov ? '<span class="tag tag-override">Custom</span>' : '') +
            (hasFatigue ? '<span class="tag tag-fatigue" title="Heavy fixture congestion">Fatigue</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="fx-board-right">' +
          '<div class="prob-labels mono num">' +
            '<span class="pl-h">' + pct(pred.pHome, 0) + '</span>' +
            '<span class="pl-d">' + pct(pred.pDraw, 0) + '</span>' +
            '<span class="pl-a">' + pct(pred.pAway, 0) + '</span>' +
          '</div>' +
          '<div class="prob-bar">' +
            '<div class="pb-h" style="width:' + (pred.pHome * 100).toFixed(1) + '%"></div>' +
            '<div class="pb-d" style="width:' + (pred.pDraw * 100).toFixed(1) + '%"></div>' +
            '<div class="pb-a" style="width:' + (pred.pAway * 100).toFixed(1) + '%"></div>' +
          '</div>' +
          '<div class="fx-right-foot">' +
            '<span class="mono num">' + ENG.formatOdds(pred.pHome, state.oddsFmt) + ' &middot; ' + ENG.formatOdds(pred.pAway, state.oddsFmt) + '</span>' +
            '<button class="mini-btn' + (inCmp ? ' active' : '') + '" data-cmp-toggle="' + esc(fx.id) + '">' + (inCmp ? 'In Desk' : '+ Cmp') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join("");

    listEl.querySelectorAll("[data-cmp-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (window.PitchIQV8) {
          window.PitchIQV8.toggleCompare(btn.getAttribute("data-cmp-toggle"));
          renderMatchesList();
        }
      });
    });
    listEl.querySelectorAll("[data-fx-id]").forEach(function (el) {
      el.addEventListener("click", function () {
        state.selectedFixtureId = el.getAttribute("data-fx-id");
        renderMatchesList();
        renderInspector();
      });
    });

    if (pagEl) {
      pagEl.innerHTML =
        '<button class="btn-ghost" id="pg-prev"' + (state.page <= 1 ? ' disabled' : '') + '>Previous</button>' +
        '<span>Page <strong>' + state.page + '</strong> of <strong>' + totalPages + '</strong> (' + items.length + ' matches)</span>' +
        '<button class="btn-ghost" id="pg-next"' + (state.page >= totalPages ? ' disabled' : '') + '>Next</button>';
      var prevB = document.getElementById("pg-prev");
      var nextB = document.getElementById("pg-next");
      if (prevB) prevB.addEventListener("click", function () { if (state.page > 1) { state.page--; renderMatchesList(); } });
      if (nextB) nextB.addEventListener("click", function () { if (state.page < totalPages) { state.page++; renderMatchesList(); } });
    }
  }

  function renderInspector() {
    var box = document.getElementById("match-inspector");
    if (!box) return;
    var fx = getFixtureById(state.selectedFixtureId);
    if (!fx) return;

    var h = safeClub(fx.home), a = safeClub(fx.away);
    var mods = state.matchMods[fx.id] || {};
    var pred = ENG.predictMatch(fx.home, fx.away, {
      comp: fx.comp,
      round: fx.round,
      knockout: Boolean(fx.knockout),
      leg: fx.leg,
      neutral: mods.neutral !== undefined ? mods.neutral : Boolean(fx.neutral),
      homeInjury: mods.homeInjury || 0,
      awayInjury: mods.awayInjury || 0,
      homeRest: mods.homeRest !== undefined ? mods.homeRest : 4,
      awayRest: mods.awayRest !== undefined ? mods.awayRest : 4,
    });
    var ko = ENG.formatKickoff(fx.date, fx.timeIST, state.tz);
    var ov = state.overrides[fx.id];

    var tabHtml = "";
    if (state.inspectorTab === "brief" && window.PitchIQV9 && window.PitchIQV9.buildBriefingHTML) {
      tabHtml = window.PitchIQV9.buildBriefingHTML(fx, pred);
    } else if (state.inspectorTab === "whatif" && window.PitchIQV9 && window.PitchIQV9.buildWhatIfHTML) {
      tabHtml = window.PitchIQV9.buildWhatIfHTML(fx, pred);
    } else if (state.inspectorTab === "markets") {
      tabHtml =
        '<div class="stat-grid">' +
          '<div class="stat-box"><span>Both Teams to Score</span><strong>' + pct(pred.btts) + '</strong></div>' +
          '<div class="stat-box"><span>Both Score: No</span><strong>' + pct(pred.bttsNo) + '</strong></div>' +
          '<div class="stat-box"><span>Over 1.5 Goals</span><strong>' + pct(pred.overs.o15) + '</strong></div>' +
          '<div class="stat-box"><span>Over 2.5 Goals</span><strong>' + pct(pred.overs.o25) + '</strong></div>' +
          '<div class="stat-box"><span>Over 3.5 Goals</span><strong>' + pct(pred.overs.o35) + '</strong></div>' +
          '<div class="stat-box"><span>Over 4.5 Goals</span><strong>' + pct(pred.overs.o45) + '</strong></div>' +
          '<div class="stat-box"><span>Home or Draw (1X)</span><strong>' + pct(pred.doubleChance.hd) + '</strong></div>' +
          '<div class="stat-box"><span>Draw or Away (X2)</span><strong>' + pct(pred.doubleChance.ad) + '</strong></div>' +
          '<div class="stat-box"><span>Home -1.5 Handicap</span><strong>' + pct(pred.asianHandicap.homeMinus15) + '</strong></div>' +
          '<div class="stat-box"><span>Away -1.5 Handicap</span><strong>' + pct(pred.asianHandicap.awayMinus15) + '</strong></div>' +
          '<div class="stat-box"><span>Home Win to Nil</span><strong>' + pct(pred.winToNil.home) + '</strong></div>' +
          '<div class="stat-box"><span>Away Win to Nil</span><strong>' + pct(pred.winToNil.away) + '</strong></div>' +
        '</div>' +
        '<div style="margin-top:12px;">' +
          '<div style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">TOP LIKELY SCORELINES</div>' +
          '<div class="pill-row">' +
            pred.scorelines.map(function (s) {
              return '<span class="pill" style="cursor:pointer;" data-quick-score="' + s.home + '-' + s.away + '">' + s.label + ' &bull; ' + pct(s.prob) + '</span>';
            }).join("") +
          '</div>' +
        '</div>';
    } else if (state.inspectorTab === "heatmap") {
      var maxCell = 0;
      for (var i = 0; i < 6; i++) for (var j = 0; j < 6; j++) if (pred.heat6[i][j] > maxCell) maxCell = pred.heat6[i][j];
      var hm = '<div class="heatmap-wrap"><div class="heatmap"><div class="hm-hdr">H\\A</div>';
      for (var c = 0; c < 6; c++) hm += '<div class="hm-hdr">' + c + '</div>';
      for (var r = 0; r < 6; r++) {
        hm += '<div class="hm-hdr">' + r + '</div>';
        for (var k = 0; k < 6; k++) {
          var v = pred.heat6[r][k];
          var alpha = maxCell > 0 ? Math.min(0.92, 0.1 + (v / maxCell) * 0.82) : 0.1;
          var bg = "rgba(16,185,129," + alpha.toFixed(2) + ")";
          var tc = alpha > 0.45 ? "#042f2e" : "var(--text)";
          hm += '<div class="hm-cell" style="background:' + bg + ';color:' + tc + ';" title="' + h.code + ' ' + r + ' - ' + k + ' ' + a.code + ': ' + pct(v, 2) + '" data-quick-score="' + r + '-' + k + '">' + (v * 100).toFixed(1) + '%</div>';
        }
      }
      hm += '</div><div style="font-size:11px;color:var(--text-dim);margin-top:8px;">Click any scoreline cell to set it as a custom result override and update the Final Table Simulator.</div></div>';
      tabHtml = hm;
    } else if (state.inspectorTab === "stats") {
      var rows = [
        ["Expected Goals", pred.lh, pred.la, pred.lh.toFixed(2), pred.la.toFixed(2)],
        ["Possession %", pred.stats.possH, pred.stats.possA, pred.stats.possH.toFixed(1) + "%", pred.stats.possA.toFixed(1) + "%"],
        ["Shots on Target", pred.stats.sotH, pred.stats.sotA, pred.stats.sotH.toFixed(1), pred.stats.sotA.toFixed(1)],
        ["Projected Corners", pred.stats.cornersH, pred.stats.cornersA, pred.stats.cornersH.toFixed(1), pred.stats.cornersA.toFixed(1)],
        ["Yellow Cards", pred.stats.cardsH, pred.stats.cardsA, pred.stats.cardsH.toFixed(1), pred.stats.cardsA.toFixed(1)],
        ["Clean Sheet %", pred.cleanSheets.home, pred.cleanSheets.away, pct(pred.cleanSheets.home, 0), pct(pred.cleanSheets.away, 0)],
      ];
      tabHtml = rows.map(function (rw) {
        var tot = (rw[1] + rw[2]) || 1;
        var hw = (rw[1] / tot) * 100;
        return '<div class="comp-row">' +
          '<div class="comp-head"><strong>' + rw[3] + '</strong><span style="color:var(--text-muted);">' + rw[0] + '</span><strong>' + rw[4] + '</strong></div>' +
          '<div class="comp-track"><div class="comp-h" style="width:' + hw.toFixed(1) + '%"></div><div class="comp-a" style="width:' + (100 - hw).toFixed(1) + '%"></div></div>' +
        '</div>';
      }).join("") +
      '<div style="margin-top:12px;font-size:11.5px;font-weight:700;color:var(--text-muted);">EXACT GOAL DISTRIBUTION</div>' +
      '<div class="table-wrap" style="margin-top:6px;"><table class="data-table"><thead><tr><th>Goals</th><th class="num">' + esc(h.code) + '</th><th class="num">' + esc(a.code) + '</th></tr></thead><tbody>' +
      ["0", "1", "2", "3", "4+"].map(function (lbl, idx) {
        return '<tr><td>' + lbl + '</td><td class="num">' + pct(pred.hGoalDist[idx]) + '</td><td class="num">' + pct(pred.aGoalDist[idx]) + '</td></tr>';
      }).join("") + '</tbody></table></div>';
    } else if (state.inspectorTab === "htft") {
      var pairs = [
        ["Home / Home", "HH"], ["Home / Draw", "HD"], ["Home / Away", "HA"],
        ["Draw / Home", "DH"], ["Draw / Draw", "DD"], ["Draw / Away", "DA"],
        ["Away / Home", "AH"], ["Away / Draw", "AD"], ["Away / Away", "AA"],
      ];
      tabHtml = '<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;">Half-Time / Full-Time 9-way joint probabilities (44% first-half goal share):</div>' +
        '<div class="stat-grid">' + pairs.map(function (pr) {
          return '<div class="stat-box"><span>' + pr[0] + '</span><strong>' + pct(pred.htft[pr[1]]) + '</strong></div>';
        }).join("") + '</div>';
    } else if (state.inspectorTab === "mods") {
      tabHtml =
        '<div style="margin-bottom:10px;display:flex;align-items:center;gap:8px;">' +
          '<input type="checkbox" id="mod-neutral"' + ((mods.neutral !== undefined ? mods.neutral : Boolean(fx.neutral)) ? ' checked' : '') + '>' +
          '<label for="mod-neutral" style="font-size:12.5px;">Neutral Venue (removes home advantage)</label>' +
        '</div>' +
        '<div class="slider-group"><label><span>' + esc(h.name) + ' Injury Impact</span><strong>' + (mods.homeInjury || 0) + '%</strong></label><input id="mod-hinj" type="range" min="0" max="30" step="2" value="' + (mods.homeInjury || 0) + '"></div>' +
        '<div class="slider-group"><label><span>' + esc(a.name) + ' Injury Impact</span><strong>' + (mods.awayInjury || 0) + '%</strong></label><input id="mod-ainj" type="range" min="0" max="30" step="2" value="' + (mods.awayInjury || 0) + '"></div>' +
        '<div class="slider-group"><label><span>' + esc(h.name) + ' Rest Days</span><strong>' + (mods.homeRest !== undefined ? mods.homeRest : 4) + ' days</strong></label><input id="mod-hrest" type="range" min="2" max="10" step="1" value="' + (mods.homeRest !== undefined ? mods.homeRest : 4) + '"></div>' +
        '<div class="slider-group"><label><span>' + esc(a.name) + ' Rest Days</span><strong>' + (mods.awayRest !== undefined ? mods.awayRest : 4) + ' days</strong></label><input id="mod-arest" type="range" min="2" max="10" step="1" value="' + (mods.awayRest !== undefined ? mods.awayRest : 4) + '"></div>' +
        '<button id="mod-reset" class="btn-ghost" style="width:100%;">Reset Match Modifiers</button>';
    } else if (state.inspectorTab === "why") {
      var advBlock = pred.toAdvance
        ? '<div class="ko-advance-box">' +
            '<div style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-muted);margin-bottom:5px;">Knockout Tie — Estimated Chance to Advance</div>' +
            '<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:800;margin-bottom:4px;"><span style="color:var(--win);">' + esc(h.name) + ' ' + pct(pred.toAdvance.home, 1) + '</span><span style="color:var(--accent);">' + pct(pred.toAdvance.away, 1) + ' ' + esc(a.name) + '</span></div>' +
            '<div class="prob-bar" style="margin-top:0;"><div class="pb-h" style="width:' + (pred.toAdvance.home * 100).toFixed(1) + '%"></div><div class="pb-a" style="width:' + (pred.toAdvance.away * 100).toFixed(1) + '%"></div></div>' +
            '<div style="font-size:10.5px;color:var(--text-dim);margin-top:4px;">Includes extra-time and shootout edge from Elo rating differential and venue.</div>' +
          '</div>'
        : '';
      tabHtml = advBlock +
        (pred.ensemble ? ('<div class="stat-grid" style="margin-bottom:10px;"><div class="stat-box"><span>Dixon-Coles Model</span><strong>' + pct(pred.ensemble.dc.home,0) + ' / ' + pct(pred.ensemble.dc.draw,0) + ' / ' + pct(pred.ensemble.dc.away,0) + '</strong></div><div class="stat-box"><span>Elo-Logistic Model</span><strong>' + pct(pred.ensemble.elo.home,0) + ' / ' + pct(pred.ensemble.elo.draw,0) + ' / ' + pct(pred.ensemble.elo.away,0) + '</strong></div></div>') : '') +
        '<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;"><strong>' + esc(pred.ensemble ? pred.ensemble.consensusLabel : 'Ensemble v3') + '</strong> &bull; &rho; = ' + pred.rho.toFixed(2) + ' &bull; sample: ' + pred.sampleDepth.home + ' versus ' + pred.sampleDepth.away + ' matches:</div>' +
        '<div class="factor-list">' +
        (pred.factors || []).map(function (fc) {
          var v = fc.homePct;
          var cls = v > 0.3 ? "pos" : (v < -0.3 ? "neg" : "neu");
          var sign = v >= 0 ? "+" : "";
          var w = Math.min(100, Math.abs(v) * 4.5);
          return '<div class="factor-row">' +
            '<div class="factor-top"><strong>' + esc(fc.label) + '</strong><span class="factor-val ' + cls + '">' + sign + v.toFixed(1) + '%</span></div>' +
            '<div class="factor-track"><div class="factor-fill ' + cls + '" style="width:' + w.toFixed(1) + '%"></div></div>' +
            '<div class="factor-sub">' + esc(fc.detail) + '</div>' +
          '</div>';
        }).join("") +
        '</div>';
    }

    box.innerHTML =
      '<div class="card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' + compBadge(fx.comp) + ' <span style="font-size:11.5px;color:var(--text-muted);">' + esc(roundLabel(fx.comp, fx.round)) + (fx.leg ? (' &bull; Leg ' + fx.leg) : '') + '</span>' + ((window.PitchIQV15 && window.PitchIQV15.buildTimingBadgeHTML) ? window.PitchIQV15.buildTimingBadgeHTML(fx, pred) : '') + '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span style="font-size:11.5px;color:var(--text-muted);">' + esc(ko.dateLabel) + ' &bull; ' + esc(ko.timeLabel) + '</span><button id="insp-ics-btn" class="mini-btn" title="Download calendar invite">.ics</button><button id="insp-copy-btn" class="mini-btn" title="Copy match summary text">Copy</button><button id="insp-print-btn" class="mini-btn" title="Print match card">Print</button><button id="insp-share-btn" class="mini-btn" title="Download shareable PNG card">Share</button></div>' +
        '</div>' +
        '<div class="hero-match">' +
          '<svg class="pitch-watermark" viewBox="0 0 400 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
            '<line x1="200" y1="0" x2="200" y2="140"/>' +
            '<circle cx="200" cy="70" r="34"/>' +
            '<circle cx="200" cy="70" r="2.2" fill="currentColor" stroke="none"/>' +
            '<rect x="-2" y="26" width="52" height="88"/>' +
            '<rect x="350" y="26" width="52" height="88"/>' +
          '</svg>' +
          '<div class="hero-club">' + shieldSVG(fx.home, 46) + '<strong>' + esc(h.name) + '</strong><span class="mono num">Elo ' + h.elo + ' &middot; ' + esc(h.form) + '</span></div>' +
          '<div class="hero-center"><div class="hero-xg mono num">' + pred.lh.toFixed(2) + ' – ' + pred.la.toFixed(2) + '</div><div class="hero-sub">Expected Goals</div><div style="margin-top:5px;"><span class="tag tag-override mono num">Pick ' + esc(pred.topScore.label) + '</span></div></div>' +
          '<div class="hero-club">' + shieldSVG(fx.away, 46) + '<strong>' + esc(a.name) + '</strong><span class="mono num">Elo ' + a.elo + ' &middot; ' + esc(a.form) + '</span></div>' +
        '</div>' +
        '<div style="font-size:11px;color:var(--text-dim);text-align:center;margin-top:8px;">' + esc(fx.venue) + ' &middot; Select an outcome below to add to Slip</div>' +
        '<div class="prob-triad">' +
          '<div class="pt-box" data-add-slip="home"><div class="lbl">' + esc(h.code) + ' Win</div><div class="val mono num" style="color:var(--win);">' + pct(pred.pHome, 1) + '</div><div class="odd mono num">' + ENG.formatOdds(pred.pHome, state.oddsFmt) + '</div></div>' +
          '<div class="pt-box" data-add-slip="draw"><div class="lbl">Draw</div><div class="val mono num" style="color:var(--draw);">' + pct(pred.pDraw, 1) + '</div><div class="odd mono num">' + ENG.formatOdds(pred.pDraw, state.oddsFmt) + '</div></div>' +
          '<div class="pt-box" data-add-slip="away"><div class="lbl">' + esc(a.code) + ' Win</div><div class="val mono num" style="color:var(--away);">' + pct(pred.pAway, 1) + '</div><div class="odd mono num">' + ENG.formatOdds(pred.pAway, state.oddsFmt) + '</div></div>' +
        '</div>' +
        '<div class="sub-tabs">' +
          '<button class="sub-tab' + (state.inspectorTab === "brief" ? ' active' : '') + '" data-itab="brief">Brief</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "markets" ? ' active' : '') + '" data-itab="markets">Markets</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "whatif" ? ' active' : '') + '" data-itab="whatif">What-If</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "heatmap" ? ' active' : '') + '" data-itab="heatmap">Heatmap</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "stats" ? ' active' : '') + '" data-itab="stats">Stats</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "htft" ? ' active' : '') + '" data-itab="htft">HT/FT</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "why" ? ' active' : '') + '" data-itab="why">Why</button>' +
          '<button class="sub-tab' + (state.inspectorTab === "mods" ? ' active' : '') + '" data-itab="mods">Mods</button>' +
        '</div>' +
        tabHtml +
        '<div class="override-box">' +
          '<div style="font-size:12px;"><strong>Custom Result Override</strong><div style="font-size:10.5px;color:var(--text-dim);">Syncs directly to Final Table Simulator</div></div>' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<input id="ov-h" class="score-inp" type="number" min="0" max="15" value="' + (ov ? ov.h : pred.topScore.home) + '">' +
            '<span>-</span>' +
            '<input id="ov-a" class="score-inp" type="number" min="0" max="15" value="' + (ov ? ov.a : pred.topScore.away) + '">' +
            '<button id="ov-save" class="btn-win">Save</button>' +
            (ov ? '<button id="ov-clear" class="btn-ghost">Clear</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';

    box.querySelectorAll("[data-itab]").forEach(function (t) {
      t.addEventListener("click", function () {
        state.inspectorTab = t.getAttribute("data-itab");
        renderInspector();
      });
    });

    box.querySelectorAll("[data-add-slip]").forEach(function (b) {
      b.addEventListener("click", function () {
        var mk = b.getAttribute("data-add-slip");
        var lbl = mk === "home" ? h.name + " Win" : (mk === "away" ? a.name + " Win" : "Draw");
        var pr = mk === "home" ? pred.pHome : (mk === "away" ? pred.pAway : pred.pDraw);
        toggleSlipPick(fx.id, mk, lbl, pr);
      });
    });

    box.querySelectorAll("[data-quick-score]").forEach(function (el) {
      el.addEventListener("click", function () {
        var sp = el.getAttribute("data-quick-score").split("-").map(Number);
        state.overrides[fx.id] = { h: sp[0], a: sp[1] };
        state.mcCache = {};
        persist();
        renderMatchesList();
        renderInspector();
      });
    });

    var saveB = document.getElementById("ov-save");
    if (saveB) saveB.addEventListener("click", function () {
      var vh = Math.max(0, Math.min(15, parseInt(document.getElementById("ov-h").value, 10) || 0));
      var va = Math.max(0, Math.min(15, parseInt(document.getElementById("ov-a").value, 10) || 0));
      state.overrides[fx.id] = { h: vh, a: va };
      state.mcCache = {};
      persist();
      renderMatchesList();
      renderInspector();
      if (window.PitchIQV8) window.PitchIQV8.toast("Custom result saved & synced to Table Simulator", "ok");
    });

    var clrB = document.getElementById("ov-clear");
    if (clrB) clrB.addEventListener("click", function () {
      delete state.overrides[fx.id];
      state.mcCache = {};
      persist();
      renderMatchesList();
      renderInspector();
    });

    // Modifiers listeners
    function ensureMod() {
      if (!state.matchMods[fx.id]) state.matchMods[fx.id] = {};
      return state.matchMods[fx.id];
    }
    var mNeu = document.getElementById("mod-neutral");
    if (mNeu) mNeu.addEventListener("change", function () { ensureMod().neutral = mNeu.checked; renderMatchesList(); renderInspector(); });
    ["hinj:homeInjury", "ainj:awayInjury", "hrest:homeRest", "arest:awayRest"].forEach(function (pair) {
      var sp = pair.split(":");
      var el = document.getElementById("mod-" + sp[0]);
      if (el) el.addEventListener("input", function () { ensureMod()[sp[1]] = Number(el.value); renderMatchesList(); renderInspector(); });
    });
    var mReset = document.getElementById("mod-reset");
    if (mReset) mReset.addEventListener("click", function () { delete state.matchMods[fx.id]; renderMatchesList(); renderInspector(); });
    var icsB = document.getElementById("insp-ics-btn");
    if (icsB) icsB.addEventListener("click", function () { if (window.PitchIQV7) window.PitchIQV7.downloadFixtureICS(fx); });
    var v9PS = document.getElementById("v9-pick-save");
    if (v9PS && window.PitchIQV9) v9PS.addEventListener("click", function () {
      window.PitchIQV9.saveUserPick(fx, document.getElementById("v9-pick-h").value, document.getElementById("v9-pick-a").value, pred);
      renderInspector();
      window.PitchIQV9.refreshActiveDrawer();
    });
    var v9PD = document.getElementById("v9-pick-del");
    if (v9PD && window.PitchIQV9) v9PD.addEventListener("click", function () {
      window.PitchIQV9.removeUserPick(fx.id);
      renderInspector();
      window.PitchIQV9.refreshActiveDrawer();
    });
    var v9SK = document.getElementById("v9-sim-kickoff");
    if (v9SK) v9SK.addEventListener("click", function () {
      var gh = ENG.samplePoisson(pred.lh), ga = ENG.samplePoisson(pred.la);
      var out = document.getElementById("v9-kickoff-out");
      if (out) {
        var ver = gh > ga ? (h.name + " victory") : (ga > gh ? (a.name + " victory") : "All square draw");
        out.innerHTML = 'Simulated Full Time: <strong style="color:var(--win);font-size:14px;">' + esc(h.short) + ' ' + gh + ' – ' + ga + ' ' + esc(a.short) + '</strong> (' + esc(ver) + ')';
      }
    });
    var v9SR = document.getElementById("v9-sim-rerun");
    if (v9SR) v9SR.addEventListener("click", function () { renderInspector(); });
    var cpB = document.getElementById("insp-copy-btn");
    if (cpB) cpB.addEventListener("click", function () {
      var txt = h.name + " vs " + a.name + " (" + fx.comp + " " + roundLabel(fx.comp, fx.round) + ", " + ko.dateLabel + ") | Forecast: " + pred.pickLabel + " (" + pct(pred.confidence, 0) + ") | xG " + pred.lh.toFixed(2) + "-" + pred.la.toFixed(2) + " | Top Score: " + pred.topScore.label;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { if (window.PitchIQV8) window.PitchIQV8.toast("Prediction copied to clipboard", "ok"); }).catch(function () {});
      }
    });
    var prB = document.getElementById("insp-print-btn");
    if (prB) prB.addEventListener("click", function () { window.print(); });
    var shB = document.getElementById("insp-share-btn");
    if (shB) shB.addEventListener("click", function () { if (window.PitchIQV7) window.PitchIQV7.shareMatchCard(fx.home, fx.away, pred, compName(fx.comp) + " • " + roundLabel(fx.comp, fx.round) + " • " + ko.dateLabel); });
  }

  function renderModelBacktestPanel() {
    if (window.PitchIQV7 && window.PitchIQV7.renderCountdownBanner) window.PitchIQV7.renderCountdownBanner();
    var wrap = document.getElementById("model-backtest-panel");
    if (!wrap || !ENG.evaluateBacktest) return;
    var bt = ENG.evaluateBacktest();
    if (!bt) { wrap.innerHTML = ""; return; }
    if (window.PitchIQV7 && window.PitchIQV7.renderAuditPanel) {
      window.PitchIQV7.renderAuditPanel(wrap, bt);
    }
  }

  function renderMatchesView() {
    populateMatchFilterOptions();
    if (window.PitchIQV15 && window.PitchIQV15.renderTicker) window.PitchIQV15.renderTicker();
    renderModelBacktestPanel();
    renderSpotlight();
    renderMatchesList();
    renderInspector();
  }

  // ---------- VIEW 2: FINAL TABLE SIMULATOR ----------
  function renderTableView() {
    var comp = state.simComp;
    document.querySelectorAll("[data-sim-comp]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-sim-comp") === comp);
    });
    document.querySelectorAll("[data-sim-mode]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-sim-mode") === state.simMode);
    });

    var ovCount = Object.keys(state.overrides).filter(function (k) {
      var f = getFixtureById(k);
      return f && f.comp === comp;
    }).length;
    var ovLabel = document.getElementById("sim-ov-label");
    if (ovLabel) ovLabel.textContent = ovCount + " custom override(s) active in " + compName(comp);

    var chartEl = document.getElementById("table-chart");
    var tblEl = document.getElementById("table-output");

    if (state.simMode === "justice" && window.PitchIQV7) {
      window.PitchIQV7.renderJusticeTable(comp, chartEl, tblEl);
      return;
    }
    if (state.simMode === "bracket" && window.PitchIQV7) {
      window.PitchIQV7.renderUCLBracket(chartEl, tblEl);
      return;
    }
    if (state.simMode === "race" && window.PitchIQV8) {
      window.PitchIQV8.renderRaceTracker(comp, chartEl, tblEl);
      return;
    }
    if (state.simMode === "current") {
      var rows = DATA.standings[comp] || [];
      if (chartEl) chartEl.innerHTML = renderTopBarSVG(rows.slice(0, 6).map(function (r) {
        return { code: r.code, label: safeClub(r.code).name, val: r.pts, color: safeClub(r.code).color };
      }), "Current Points Leaders (" + DATA.asOf + ")");
      tblEl.innerHTML = '<table class="data-table"><thead><tr><th>#</th><th>Club</th><th class="num">P</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">GF</th><th class="num">GA</th><th class="num">GD</th><th class="num">Pts</th></tr></thead><tbody>' +
        rows.map(function (r, idx) {
          var z = zoneClass(comp, idx + 1, rows.length);
          var gd = r.gf - r.ga;
          return '<tr><td><span class="zone-bar ' + z + '"></span>' + (idx + 1) + '</td>' +
            '<td><span style="display:inline-flex;align-items:center;gap:7px;cursor:pointer;" data-jump-club="' + esc(r.code) + '">' + shieldSVG(r.code, 22) + '<strong>' + esc(safeClub(r.code).name) + '</strong></span></td>' +
            '<td class="num">' + r.p + '</td><td class="num">' + r.w + '</td><td class="num">' + r.d + '</td><td class="num">' + r.l + '</td>' +
            '<td class="num">' + r.gf + '</td><td class="num">' + r.ga + '</td><td class="num">' + (gd >= 0 ? "+" + gd : gd) + '</td>' +
            '<td class="num"><strong>' + r.pts + '</strong></td></tr>';
        }).join("") + '</tbody></table>';
    } else if (state.simMode === "analytical") {
      var aRows = ENG.computeAnalyticalTable(comp, state.overrides);
      if (chartEl) chartEl.innerHTML = renderStackedPtsSVG(aRows.slice(0, 6));
      tblEl.innerHTML = '<table class="data-table"><thead><tr><th>#</th><th>Change</th><th>Club</th><th class="num">Current Pts</th><th class="num">Remaining</th><th class="num">Exp. Added</th><th class="num">Proj. GF</th><th class="num">Proj. GA</th><th class="num">Proj. GD</th><th class="num">Final xPts</th></tr></thead><tbody>' +
        aRows.map(function (r) {
          var z = zoneClass(comp, r.projRank, aRows.length);
          var dTxt = r.delta > 0 ? '<span style="color:var(--win);">+' + r.delta + '</span>' : (r.delta < 0 ? '<span style="color:var(--loss);">' + r.delta + '</span>' : '<span style="color:var(--text-dim);">0</span>');
          return '<tr><td><span class="zone-bar ' + z + '"></span>' + r.projRank + '</td><td>' + dTxt + '</td>' +
            '<td><span style="display:inline-flex;align-items:center;gap:7px;cursor:pointer;" data-jump-club="' + esc(r.code) + '">' + shieldSVG(r.code, 22) + '<strong>' + esc(safeClub(r.code).name) + '</strong></span></td>' +
            '<td class="num">' + r.currPts + '</td><td class="num">' + r.remGames + '</td><td class="num">+' + r.xPtsRem.toFixed(1) + '</td>' +
            '<td class="num">' + r.projGf.toFixed(1) + '</td><td class="num">' + r.projGa.toFixed(1) + '</td><td class="num">' + (r.projGd >= 0 ? "+" : "") + r.projGd.toFixed(1) + '</td>' +
            '<td class="num"><strong>' + r.projPts.toFixed(1) + '</strong></td></tr>';
        }).join("") + '</tbody></table>';
    } else {
      var cacheKey = comp + "_" + state.simRuns;
      var mcRows = state.mcCache[cacheKey];
      if (!mcRows) {
        chartEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">Click <strong>Run Monte Carlo Simulation</strong> above to compute exact Title, Top 4/8, Play-off, and Relegation probabilities across ' + state.simRuns + ' randomized full-season runs.</div>';
        tblEl.innerHTML = "";
        return;
      }
      chartEl.innerHTML = renderTopBarSVG(mcRows.slice(0, 6).map(function (r) {
        return { code: r.code, label: safeClub(r.code).name, val: r.titlePct, suffix: "%", color: safeClub(r.code).color };
      }), "Title Probability Leaders (" + state.simRuns + " Simulated Seasons)");

      if (comp === "UCL") {
        tblEl.innerHTML = '<table class="data-table"><thead><tr><th>#</th><th>Club</th><th class="num">Avg Pts</th><th class="num">Range</th><th class="num">Finish 1st %</th><th class="num">Top 8 (R16) %</th><th class="num">Play-off (9-24) %</th><th class="num">Eliminated %</th></tr></thead><tbody>' +
          mcRows.map(function (r, idx) {
            var z = zoneClass(comp, idx + 1, mcRows.length);
            return '<tr><td><span class="zone-bar ' + z + '"></span>' + (idx + 1) + '</td>' +
              '<td><span style="display:inline-flex;align-items:center;gap:7px;cursor:pointer;" data-jump-club="' + esc(r.code) + '">' + shieldSVG(r.code, 22) + '<strong>' + esc(safeClub(r.code).name) + '</strong></span></td>' +
              '<td class="num"><strong>' + r.avgPts.toFixed(1) + '</strong></td><td class="num">' + r.minPts + '-' + r.maxPts + '</td>' +
              '<td class="num">' + r.titlePct.toFixed(1) + '%</td><td class="num" style="color:var(--win);">' + r.top8Pct.toFixed(1) + '%</td>' +
              '<td class="num" style="color:var(--draw);">' + r.playoffPct.toFixed(1) + '%</td><td class="num" style="color:var(--loss);">' + r.relPct.toFixed(1) + '%</td></tr>';
          }).join("") + '</tbody></table>';
      } else {
        tblEl.innerHTML = '<table class="data-table"><thead><tr><th>#</th><th>Club</th><th class="num">Avg Pts</th><th class="num">Range</th><th class="num">Title %</th><th class="num">Top 4 (UCL) %</th><th class="num">Top 6 (Europe) %</th><th class="num">Relegation %</th></tr></thead><tbody>' +
          mcRows.map(function (r, idx) {
            var z = zoneClass(comp, idx + 1, mcRows.length);
            return '<tr><td><span class="zone-bar ' + z + '"></span>' + (idx + 1) + '</td>' +
              '<td><span style="display:inline-flex;align-items:center;gap:7px;cursor:pointer;" data-jump-club="' + esc(r.code) + '">' + shieldSVG(r.code, 22) + '<strong>' + esc(safeClub(r.code).name) + '</strong></span></td>' +
              '<td class="num"><strong>' + r.avgPts.toFixed(1) + '</strong></td><td class="num">' + r.minPts + '-' + r.maxPts + '</td>' +
              '<td class="num" style="color:var(--win);">' + r.titlePct.toFixed(1) + '%</td><td class="num" style="color:var(--accent);">' + r.top4Pct.toFixed(1) + '%</td>' +
              '<td class="num" style="color:var(--draw);">' + r.top6Pct.toFixed(1) + '%</td><td class="num" style="color:var(--loss);">' + r.relPct.toFixed(1) + '%</td></tr>';
          }).join("") + '</tbody></table>';
      }
    }

    tblEl.querySelectorAll("[data-jump-club]").forEach(function (el) {
      el.addEventListener("click", function () {
        state.selectedClub = el.getAttribute("data-jump-club");
        setView("clubs");
      });
    });
  }

  function zoneClass(comp, rank, total) {
    if (comp === "UCL") {
      if (rank <= 8) return "zone-win";
      if (rank <= 24) return "zone-el";
      return "zone-rel";
    }
    if (rank === 1) return "zone-win";
    if (rank <= 4) return "zone-ucl";
    if (rank <= 6) return "zone-el";
    if (rank > total - 3) return "zone-rel";
    return "";
  }

  function renderStackedPtsSVG(rows) {
    var maxP = Math.max(10, Math.max.apply(null, rows.map(function (r) { return r.projPts; })));
    var out = '<div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">Top 6 Projected Final Points (Current + Expected Remaining)</div>';
    rows.forEach(function (r) {
      var wCur = (r.currPts / maxP) * 100;
      var wRem = (r.xPtsRem / maxP) * 100;
      out += '<div style="margin-bottom:7px;">' +
        '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;"><span><strong>' + esc(safeClub(r.code).name) + '</strong></span><span class="num">' + r.currPts + ' + ' + r.xPtsRem.toFixed(1) + ' = <strong>' + r.projPts.toFixed(1) + ' pts</strong></span></div>' +
        '<div style="display:flex;height:12px;background:var(--bg-input);border-radius:6px;overflow:hidden;">' +
          '<div style="width:' + wCur.toFixed(1) + '%;background:var(--accent);"></div>' +
          '<div style="width:' + wRem.toFixed(1) + '%;background:var(--win);"></div>' +
        '</div>' +
      '</div>';
    });
    return out;
  }

  function renderTopBarSVG(items, heading) {
    var maxV = Math.max(1, Math.max.apply(null, items.map(function (r) { return r.val; })));
    var out = '<div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">' + esc(heading) + '</div>';
    items.forEach(function (it) {
      var w = (it.val / maxV) * 100;
      out += '<div style="margin-bottom:7px;">' +
        '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;"><strong>' + esc(it.label) + '</strong><span>' + it.val.toFixed(1) + (it.suffix || " pts") + '</span></div>' +
        '<div style="height:11px;background:var(--bg-input);border-radius:6px;overflow:hidden;"><div style="width:' + w.toFixed(1) + '%;height:100%;background:var(--win);"></div></div>' +
      '</div>';
    });
    return out;
  }

  function exportTableCSV() {
    var comp = state.simComp;
    var csv = "";
    if (state.simMode === "monte" && state.mcCache[comp + "_" + state.simRuns]) {
      var mr = state.mcCache[comp + "_" + state.simRuns];
      csv = "Rank,Code,Club,AvgPts,TitlePct,Top4Pct,Top6Pct,RelPct\n" + mr.map(function (r, i) {
        return [i + 1, r.code, '"' + safeClub(r.code).name + '"', r.avgPts.toFixed(2), r.titlePct.toFixed(1), r.top4Pct.toFixed(1), r.top6Pct.toFixed(1), r.relPct.toFixed(1)].join(",");
      }).join("\n");
    } else {
      var ar = ENG.computeAnalyticalTable(comp, state.overrides);
      csv = "Rank,Code,Club,CurrentPts,Remaining,ExpAdded,FinalXPts,ProjGD\n" + ar.map(function (r) {
        return [r.projRank, r.code, '"' + safeClub(r.code).name + '"', r.currPts, r.remGames, r.xPtsRem.toFixed(2), r.projPts.toFixed(2), r.projGd.toFixed(2)].join(",");
      }).join("\n");
    }
    var blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "pitchiq_" + comp.toLowerCase() + "_projection.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---------- VIEW 3: CLUB HUB & DEEP ANALYTICS ----------
  function renderClubsView() {
    var sel = document.getElementById("club-hub-select");
    if (sel && sel.options.length === 0) {
      Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; }).sort(function (a, b) {
        return a.name.localeCompare(b.name);
      }).forEach(function (cl) {
        var opt = document.createElement("option");
        opt.value = cl.code;
        opt.textContent = cl.name + " (" + cl.league + ")";
        sel.appendChild(opt);
      });
    }
    if (sel) sel.value = state.selectedClub;

    var club = DATA.clubs[state.selectedClub];
    if (!club) return;

    var runIn = ENG.getClubRunIn(club.code);
    var avgFDR = runIn.length ? (runIn.reduce(function (acc, x) { return acc + x.fdr; }, 0) / runIn.length) : 0;
    var projAdd = runIn.reduce(function (acc, x) { return acc + x.expPts; }, 0);

    var headerEl = document.getElementById("club-hub-header");
    headerEl.innerHTML =
      '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
        shieldSVG(club.code, 58) +
        '<div>' +
          '<h2 style="margin:0;font-size:22px;">' + esc(club.name) + '</h2>' +
          '<div style="color:var(--text-muted);font-size:12.5px;">' + esc(club.stadium) + ' &bull; ' + esc(compName(club.league)) + (club.inUCL && club.league !== "UCL" ? " + UCL" : "") + '</div>' +
          '<div style="display:flex;gap:6px;align-items:center;margin-top:6px;">' +
            ((window.PitchIQV15 && window.PitchIQV15.buildFormMomentumHTML) ? window.PitchIQV15.buildFormMomentumHTML(club.form, false) : club.form.split("").map(function (ch) { return '<span class="form-badge f-' + ch + '">' + ch + '</span>'; }).join("")) +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;gap:16px;flex-wrap:wrap;">' +
        '<div><div class="kpi-label">Elo Rating</div><div style="font-size:20px;font-weight:800;">' + club.elo + '</div></div>' +
        '<div><div class="kpi-label">Attack xG</div><div style="font-size:20px;font-weight:800;color:var(--win);">' + club.attXG.toFixed(2) + '</div></div>' +
        '<div><div class="kpi-label">Defense xGA</div><div style="font-size:20px;font-weight:800;color:var(--loss);">' + club.defXG.toFixed(2) + '</div></div>' +
        '<div><div class="kpi-label">Avg Run-In FDR</div><div style="font-size:20px;font-weight:800;">' + avgFDR.toFixed(2) + ' / 5</div></div>' +
        '<div><div class="kpi-label">Proj. Added Pts</div><div style="font-size:20px;font-weight:800;color:var(--accent);">+' + projAdd.toFixed(1) + '</div></div>' +
        '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
          '<button id="club-fav-btn" class="star-btn' + (window.PitchIQV7 && window.PitchIQV7.isClubFav(club.code) ? ' active' : '') + '"><svg viewBox="0 0 24 24" width="12" height="12" fill="' + (window.PitchIQV7 && window.PitchIQV7.isClubFav(club.code) ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1.5px;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' + (window.PitchIQV7 && window.PitchIQV7.isClubFav(club.code) ? 'Saved' : 'Follow') + '</button>' +
          '<button id="club-pin-btn" class="mini-btn">Pin Countdown</button>' +
          '<button id="club-ics-btn" class="mini-btn">Run-In (.ics)</button>' +
        '</div>' +
      '</div>';

    // 6-axis SVG radar
    document.getElementById("club-radar-wrap").innerHTML = buildRadarSVG([
      { name: club.name, color: "var(--win)", vals: [club.finishing, club.defense, club.poss, club.press, club.discipline, Math.min(98, club.formPts * 6.5)] },
    ], ["Attack", "Defense", "Possession", "Pressing", "Discipline", "Form"]);

    // Trajectory SVG line chart
    var baseRow = (DATA.standings[club.league] || DATA.standings.UCL).find(function (r) { return r.code === club.code; });
    var startPts = baseRow ? baseRow.pts : 0;
    var ptsCurve = [startPts];
    var runAcc = startPts;
    runIn.forEach(function (g) { runAcc += g.expPts; ptsCurve.push(runAcc); });
    document.getElementById("club-traj-wrap").innerHTML = buildLineChartSVG(ptsCurve, club.name + " Projected Cumulative Points Trajectory");

    // FDR grid
    document.getElementById("club-fdr-grid").innerHTML = runIn.map(function (g) {
      return '<div class="fdr-tile fdr-' + g.fdr + '">' +
        '<div style="display:flex;justify-content:space-between;font-size:10px;opacity:0.9;"><span>' + esc(g.comp) + ' R' + g.round + '</span><span>FDR ' + g.fdr + '</span></div>' +
        '<div style="font-weight:800;margin:3px 0;">' + (g.isHome ? "vs " : "@ ") + esc(g.oppCode) + '</div>' +
        '<div style="font-size:10.5px;opacity:0.95;">' + esc(g.date) + ' &bull; ' + pct(g.winProb, 0) + ' win</div>' +
      '</div>';
    }).join("");

    if (window.PitchIQV7) {
      window.PitchIQV7.renderTacticalMatrix(club.code);
      if (window.PitchIQV8) {
        window.PitchIQV8.renderClubFatigueCard(club.code);
        window.PitchIQV8.renderClubGoalTiming(club.code);
      }
      if (window.PitchIQV9 && window.PitchIQV9.renderClubFormTrend) {
        window.PitchIQV9.renderClubFormTrend(club.code);
      }
      var cfb = document.getElementById("club-fav-btn");
      if (cfb) cfb.addEventListener("click", function () { window.PitchIQV7.toggleFavClub(club.code); renderClubsView(); });
      var cpb = document.getElementById("club-pin-btn");
      if (cpb) cpb.addEventListener("click", function () { window.PitchIQV7.pinClub(club.code); renderClubsView(); });
      var cib = document.getElementById("club-ics-btn");
      if (cib) cib.addEventListener("click", function () { window.PitchIQV7.downloadClubRunInICS(club.code); });
    }
  }

  function buildRadarSVG(seriesList, labels) {
    var cx = 150, cy = 140, R = 95, n = labels.length;
    var svg = '<svg viewBox="0 0 300 280" style="width:100%;max-width:340px;display:block;margin:0 auto;">';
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
      var lx = cx + (R + 22) * Math.cos(ang);
      var ly = cy + (R + 18) * Math.sin(ang);
      svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + R * Math.cos(ang)).toFixed(1) + '" y2="' + (cy + R * Math.sin(ang)).toFixed(1) + '" stroke="var(--border)" stroke-width="1"/>';
      svg += '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="var(--text-muted)" font-weight="600">' + esc(labels[i]) + '</text>';
    }
    seriesList.forEach(function (s) {
      var pts = s.vals.map(function (v, idx) {
        var rr = (Math.max(15, Math.min(100, v)) / 100) * R;
        var ang = -Math.PI / 2 + (idx * 2 * Math.PI / n);
        return (cx + rr * Math.cos(ang)).toFixed(1) + "," + (cy + rr * Math.sin(ang)).toFixed(1);
      });
      svg += '<polygon points="' + pts.join(" ") + '" fill="' + s.color + '" fill-opacity="0.22" stroke="' + s.color + '" stroke-width="2.2"/>';
    });
    svg += '</svg>';
    return svg;
  }

  function buildLineChartSVG(values, title) {
    if (!values.length) return "";
    var W = 440, H = 220, pad = 34;
    var minV = Math.floor(Math.min.apply(null, values) - 2);
    var maxV = Math.ceil(Math.max.apply(null, values) + 3);
    var span = Math.max(1, maxV - minV);
    var pts = values.map(function (v, idx) {
      var x = pad + (idx / Math.max(1, values.length - 1)) * (W - pad * 2);
      var y = (H - pad) - ((v - minV) / span) * (H - pad * 2);
      return x.toFixed(1) + "," + y.toFixed(1);
    });
    var area = pad + "," + (H - pad) + " " + pts.join(" ") + " " + (W - pad) + "," + (H - pad);
    return '<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:4px;text-align:center;">' + esc(title) + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;display:block;">' +
        '<line x1="' + pad + '" y1="' + pad + '" x2="' + pad + '" y2="' + (H - pad) + '" stroke="var(--border)"/>' +
        '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - pad) + '" y2="' + (H - pad) + '" stroke="var(--border)"/>' +
        '<text x="' + (pad - 6) + '" y="' + (pad + 4) + '" text-anchor="end" font-size="10" fill="var(--text-dim)">' + maxV + '</text>' +
        '<text x="' + (pad - 6) + '" y="' + (H - pad) + '" text-anchor="end" font-size="10" fill="var(--text-dim)">' + minV + '</text>' +
        '<polygon points="' + area + '" fill="var(--accent)" fill-opacity="0.16"/>' +
        '<polyline points="' + pts.join(" ") + '" fill="none" stroke="var(--accent)" stroke-width="2.5"/>' +
        '<text x="' + (W - pad) + '" y="' + (H - 12) + '" text-anchor="end" font-size="10" fill="var(--text-dim)">End of Season (' + values[values.length - 1].toFixed(1) + ' pts)</text>' +
        '<text x="' + pad + '" y="' + (H - 12) + '" font-size="10" fill="var(--text-dim)">Now (' + values[0] + ')</text>' +
      '</svg>';
  }

  // ---------- VIEW 4: VALUE EDGE & ACCUMULATOR BUILDER ----------
  function renderValueView() {
    var fxSel = document.getElementById("val-fx-select");
    if (fxSel && fxSel.options.length === 0) {
      DATA.fixtures.forEach(function (f) {
        var opt = document.createElement("option");
        opt.value = f.id;
        opt.textContent = "[" + f.comp + "] " + safeClub(f.home).name + " vs " + safeClub(f.away).name + " (" + f.date + ")";
        fxSel.appendChild(opt);
      });
    }
    if (fxSel) fxSel.value = state.valueFixtureId;
    var fx = getFixtureById(state.valueFixtureId);
    var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg });

    var probMap = {
      home: pred.pHome,
      draw: pred.pDraw,
      away: pred.pAway,
      btts: pred.btts,
      over25: pred.overs.o25,
      under25: pred.overs.u25,
    };
    var modelProb = probMap[state.valueMarket] || pred.pHome;
    var bookOdds = parseFloat(state.valueBookOdds) || 2.0;
    var bankroll = parseFloat(state.valueBankroll) || 5000;
    var frac = parseFloat(state.valueKellyFrac) || 0.25;
    var res = ENG.calcValueKelly(modelProb, bookOdds, bankroll, frac);

    var out = document.getElementById("val-result-box");
    if (res) {
      var badge = res.isValue ? '<span class="tag tag-override">POSITIVE EXPECTED VALUE (+EV)</span>' : '<span class="tag tag-neutral">NO EDGE / OVERPRICED</span>';
      out.innerHTML =
        '<div style="margin-bottom:10px;">' + badge + '</div>' +
        '<div class="stat-grid">' +
          '<div class="stat-box"><span>Model Probability</span><strong>' + pct(modelProb, 2) + '</strong></div>' +
          '<div class="stat-box"><span>Fair Model Odds</span><strong>' + ENG.formatOdds(modelProb, state.oddsFmt) + '</strong></div>' +
          '<div class="stat-box"><span>Book Implied Prob</span><strong>' + res.impliedProb.toFixed(2) + '%</strong></div>' +
          '<div class="stat-box"><span>Model Edge</span><strong style="color:' + (res.edgePct > 0 ? 'var(--win)' : 'var(--loss)') + ';">' + (res.edgePct >= 0 ? "+" : "") + res.edgePct.toFixed(2) + '%</strong></div>' +
          '<div class="stat-box"><span>Expected Value (EV)</span><strong style="color:' + (res.evPct > 0 ? 'var(--win)' : 'var(--loss)') + ';">' + (res.evPct >= 0 ? "+" : "") + res.evPct.toFixed(2) + '%</strong></div>' +
          '<div class="stat-box"><span>Kelly Stake (' + Math.round(frac * 100) + '%)</span><strong style="color:var(--accent);">&#8377;' + res.stake.toFixed(0) + ' (' + res.kellyPct.toFixed(2) + '%)</strong></div>' +
        '</div>';
    }

    // Top high-confidence picks list (Safe Treble candidates)
    var scored = DATA.fixtures.slice(0, 60).map(function (f) {
      var p = ENG.predictMatch(f.home, f.away, { comp: f.comp, round: f.round, neutral: Boolean(f.neutral), knockout: Boolean(f.knockout), leg: f.leg });
      var bestSide = p.pHome >= p.pAway ? "home" : "away";
      var bestP = Math.max(p.pHome, p.pAway);
      var lbl = bestSide === "home" ? DATA.clubs[f.home].name + " Win" : DATA.clubs[f.away].name + " Win";
      return { fx: f, side: bestSide, prob: bestP, lbl: lbl };
    });
    scored.sort(function (u, v) { return v.prob - u.prob; });
    var top8 = scored.slice(0, 8);
    document.getElementById("safe-picks-list").innerHTML = top8.map(function (it, i) {
      return '<div class="slip-item">' +
        '<div><div style="font-size:11px;color:var(--text-muted);">' + esc(it.fx.comp) + ' &bull; ' + esc(it.fx.date) + '</div>' +
        '<div style="font-weight:700;">' + esc(it.lbl) + '</div>' +
        '<div style="font-size:11px;color:var(--win);">' + pct(it.prob) + ' &bull; Fair ' + ENG.formatOdds(it.prob, state.oddsFmt) + '</div></div>' +
        '<button class="mini-btn" data-add-top="' + i + '">+ Slip</button></div>';
    }).join("");

    document.getElementById("safe-picks-list").querySelectorAll("[data-add-top]").forEach(function (b) {
      b.addEventListener("click", function () {
        var it = top8[Number(b.getAttribute("data-add-top"))];
        toggleSlipPick(it.fx.id, it.side, it.lbl, it.prob);
      });
    });

    var genBtn = document.getElementById("btn-gen-treble");
    if (genBtn) genBtn.onclick = function () {
      state.slip = top8.slice(0, 3).map(function (it) {
        return {
          fixtureId: it.fx.id,
          marketKey: it.side,
          match: safeClub(it.fx.home).name + " vs " + safeClub(it.fx.away).name,
          comp: it.fx.comp,
          label: it.lbl,
          prob: it.prob,
        };
      });
      persist();
      updateSlipBadge();
      openDrawer();
    };
    if (window.PitchIQV7 && window.PitchIQV7.renderMatchweekScanner) {
      window.PitchIQV7.renderMatchweekScanner(document.getElementById("value-scanner-wrap"));
    }
  }

  // ---------- VIEW 5: HEAD-TO-HEAD LAB ----------
  function renderH2HView() {
    var hs = document.getElementById("h2h-home-sel");
    var as = document.getElementById("h2h-away-sel");
    if (hs && hs.options.length === 0) {
      var list = Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; }).sort(function (a, b) {
        return a.name.localeCompare(b.name);
      });
      list.forEach(function (cl) {
        var o1 = document.createElement("option"); o1.value = cl.code; o1.textContent = cl.name + " (" + cl.league + ")"; hs.appendChild(o1);
        var o2 = document.createElement("option"); o2.value = cl.code; o2.textContent = cl.name + " (" + cl.league + ")"; as.appendChild(o2);
      });
    }
    if (hs) hs.value = state.h2hHome;
    if (as) as.value = state.h2hAway;

    var h = DATA.clubs[state.h2hHome], a = DATA.clubs[state.h2hAway];
    var pred = ENG.predictMatch(state.h2hHome, state.h2hAway, {
      neutral: state.h2hNeutral,
      homeInjury: state.h2hHomeInj,
      awayInjury: state.h2hAwayInj,
      homeRest: state.h2hHomeRest,
      awayRest: state.h2hAwayRest,
      weather: state.h2hWeather,
      tempo: state.h2hTempo,
    });

    document.getElementById("h2h-result-card").innerHTML =
      '<div class="hero-match">' +
        '<svg class="pitch-watermark" viewBox="0 0 400 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
          '<line x1="200" y1="0" x2="200" y2="140"/>' +
          '<circle cx="200" cy="70" r="34"/>' +
          '<circle cx="200" cy="70" r="2.2" fill="currentColor" stroke="none"/>' +
          '<rect x="-2" y="26" width="52" height="88"/>' +
          '<rect x="350" y="26" width="52" height="88"/>' +
        '</svg>' +
        '<div class="hero-club">' + shieldSVG(h.code, 50) + '<strong>' + esc(h.name) + '</strong><span class="mono num">Elo ' + h.elo + '</span></div>' +
        '<div class="hero-center"><div class="hero-xg mono num">' + pred.lh.toFixed(2) + ' – ' + pred.la.toFixed(2) + '</div><div class="hero-sub">Expected Goals</div><div style="margin-top:5px;"><span class="tag tag-override mono num">Likely ' + esc(pred.topScore.label) + '</span></div></div>' +
        '<div class="hero-club">' + shieldSVG(a.code, 50) + '<strong>' + esc(a.name) + '</strong><span class="mono num">Elo ' + a.elo + '</span></div>' +
      '</div>' +
      '<div class="prob-triad">' +
        '<div class="pt-box"><div class="lbl">' + esc(h.code) + ' Win</div><div class="val mono num" style="color:var(--win);">' + pct(pred.pHome) + '</div><div class="odd mono num">' + ENG.formatOdds(pred.pHome, state.oddsFmt) + '</div></div>' +
        '<div class="pt-box"><div class="lbl">Draw</div><div class="val mono num" style="color:var(--draw);">' + pct(pred.pDraw) + '</div><div class="odd mono num">' + ENG.formatOdds(pred.pDraw, state.oddsFmt) + '</div></div>' +
        '<div class="pt-box"><div class="lbl">' + esc(a.code) + ' Win</div><div class="val mono num" style="color:var(--away);">' + pct(pred.pAway) + '</div><div class="odd mono num">' + ENG.formatOdds(pred.pAway, state.oddsFmt) + '</div></div>' +
      '</div>' +
      '<div class="stat-grid">' +
        '<div class="stat-box"><span>Both Teams to Score</span><strong>' + pct(pred.btts) + '</strong></div>' +
        '<div class="stat-box"><span>Over 2.5 Goals</span><strong>' + pct(pred.overs.o25) + '</strong></div>' +
        '<div class="stat-box"><span>Expected Corners</span><strong>' + pred.stats.cornersH.toFixed(1) + ' - ' + pred.stats.cornersA.toFixed(1) + '</strong></div>' +
        '<div class="stat-box"><span>Expected Possession</span><strong>' + pred.stats.possH.toFixed(0) + '% - ' + pred.stats.possA.toFixed(0) + '%</strong></div>' +
      '</div>';

    document.getElementById("h2h-radar-wrap").innerHTML =
      buildRadarSVG([
        { name: h.name, color: "var(--win)", vals: [h.finishing, h.defense, h.poss, h.press, h.discipline, Math.min(98, h.formPts * 6.5)] },
        { name: a.name, color: "var(--accent)", vals: [a.finishing, a.defense, a.poss, a.press, a.discipline, Math.min(98, a.formPts * 6.5)] },
      ], ["Attack", "Defense", "Possession", "Pressing", "Discipline", "Form"]) +
      '<div style="display:flex;justify-content:center;gap:16px;font-size:12px;margin-top:4px;">' +
        '<span style="color:var(--win);font-weight:700;">&#9679; ' + esc(h.name) + '</span>' +
        '<span style="color:var(--accent);font-weight:700;">&#9679; ' + esc(a.name) + '</span>' +
      '</div>';

    // Live Injury Sensitivity Curve for Home Team (0% to 30%)
    var injCurve = [];
    for (var inj = 0; inj <= 30; inj += 5) {
      var p2 = ENG.predictMatch(state.h2hHome, state.h2hAway, {
        neutral: state.h2hNeutral, homeInjury: inj, awayInjury: state.h2hAwayInj,
        homeRest: state.h2hHomeRest, awayRest: state.h2hAwayRest, weather: state.h2hWeather, tempo: state.h2hTempo
      });
      injCurve.push(p2.pHome * 100);
    }
    document.getElementById("h2h-sens-wrap").innerHTML = buildLineChartSVG(injCurve, h.name + " Win % Sensitivity to Injury Impact (0% to 30%)") + '<button id="h2h-share-btn" class="mini-btn" style="margin-top:8px;">Share H2H Card (PNG)</button>';
    var hsb = document.getElementById("h2h-share-btn");
    if (hsb) hsb.addEventListener("click", function () { if (window.PitchIQV7) window.PitchIQV7.shareMatchCard(h.code, a.code, pred, "Head-to-Head Lab Forecast"); });
    if (window.PitchIQV7 && window.PitchIQV7.renderH2HPastMeetings) {
      window.PitchIQV7.renderH2HPastMeetings(state.h2hHome, state.h2hAway);
    }
  }

  // ---------- COMMAND PALETTE (Ctrl+K / Cmd+K) ----------
  function openCmdPalette() {
    document.getElementById("cmd-modal").classList.add("open");
    var inp = document.getElementById("cmd-input");
    inp.value = "";
    renderCmdResults("");
    setTimeout(function () { inp.focus(); }, 40);
  }

  function closeCmdPalette() {
    document.getElementById("cmd-modal").classList.remove("open");
  }

  function renderCmdResults(q) {
    var box = document.getElementById("cmd-results");
    var s = q.trim().toLowerCase();
    var html = "";
    var navs = [
      ["matches", "Go to Matches & Predictions"],
      ["past", "Go to Past Match Analysis (FotMob Match Centre)"],
      ["players", "Go to Player Stats & Thermal Heatmaps"],
      ["table", "Go to Final Table Simulator"],
      ["clubs", "Go to Club Hub & Deep Analytics"],
      ["value", "Go to Value Edge & Accumulator Builder"],
      ["h2h", "Go to Head-to-Head Lab"],
    ];
    navs.forEach(function (n) {
      if (!s || n[1].toLowerCase().indexOf(s) >= 0) {
        html += '<div class="cmd-item" data-cmd-view="' + n[0] + '"><span>' + n[1] + '</span><span class="kbd">Page</span></div>';
      }
    });
    var clubMatches = Object.keys(DATA.clubs).map(function (c) { return DATA.clubs[c]; }).filter(function (cl) {
      return !s || cl.name.toLowerCase().indexOf(s) >= 0 || cl.code.toLowerCase().indexOf(s) >= 0;
    }).slice(0, 6);
    clubMatches.forEach(function (cl) {
      html += '<div class="cmd-item" data-cmd-club="' + cl.code + '"><span style="display:flex;align-items:center;gap:7px;">' + shieldSVG(cl.code, 20) + esc(cl.name) + '</span><span class="kbd">Club</span></div>';
    });
    if (window.PitchIQFotMob && window.PitchIQFotMob.getPlayers) {
      var pMatches = window.PitchIQFotMob.getPlayers().filter(function (pl) {
        return !s || pl.name.toLowerCase().indexOf(s) >= 0 || pl.role.toLowerCase().indexOf(s) >= 0;
      }).slice(0, 6);
      pMatches.forEach(function (pl) {
        html += '<div class="cmd-item" data-cmd-player="' + esc(pl.id) + '"><span style="display:flex;align-items:center;gap:7px;">' + shieldSVG(pl.club, 20) + esc(pl.name) + ' <span style="font-size:11px;color:var(--text-muted);">(' + esc(pl.pos) + ')</span></span><span class="kbd">Player</span></div>';
      });
    }
    box.innerHTML = html || '<div style="padding:12px;color:var(--text-muted);text-align:center;">No matches found.</div>';

    box.querySelectorAll("[data-cmd-view]").forEach(function (el) {
      el.addEventListener("click", function () { closeCmdPalette(); setView(el.getAttribute("data-cmd-view")); });
    });
    box.querySelectorAll("[data-cmd-club]").forEach(function (el) {
      el.addEventListener("click", function () { closeCmdPalette(); state.selectedClub = el.getAttribute("data-cmd-club"); setView("clubs"); });
    });
    box.querySelectorAll("[data-cmd-player]").forEach(function (el) {
      el.addEventListener("click", function () { closeCmdPalette(); if (window.PitchIQFotMob) window.PitchIQFotMob.openPlayer(el.getAttribute("data-cmd-player")); });
    });
  }

  // ---------- LIVE BACKEND SYNC MODAL ----------
  function openApiModal() {
    document.getElementById("api-url-inp").value = state.backendUrl || "http://localhost:8000";
    if (window.PitchIQLiveSync && window.PitchIQLiveSync.openModal) window.PitchIQLiveSync.openModal();
    else document.getElementById("api-modal").classList.add("open");
  }

  // ---------- INIT BINDINGS ----------
  function init() {
    syncTheme();
    updateSlipBadge();

    // Register Service Worker safely only on http/https
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.protocol === "http:")) {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    }

    document.querySelectorAll(".nav-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { setView(btn.getAttribute("data-view")); });
    });
    document.getElementById("brand-home").addEventListener("click", function () { setView("matches"); });

    document.getElementById("theme-select").addEventListener("change", function (e) {
      state.theme = e.target.value; syncTheme(); persist();
    });
    document.getElementById("tz-select").value = state.tz;
    document.getElementById("tz-select").addEventListener("change", function (e) {
      state.tz = e.target.value; persist(); setView(state.view, false);
    });
    document.getElementById("odds-select").value = state.oddsFmt;
    document.getElementById("odds-select").addEventListener("change", function (e) {
      state.oddsFmt = e.target.value; persist(); setView(state.view, false);
    });

    document.getElementById("open-slip-btn").addEventListener("click", openDrawer);
    document.getElementById("close-slip-btn").addEventListener("click", closeDrawer);
    document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
    document.querySelectorAll("[data-drawer-tab]").forEach(function (btn) { btn.addEventListener("click", function () { state.drawerTab = btn.getAttribute("data-drawer-tab"); renderSlipDrawer(); }); });

    document.getElementById("open-cmd-btn").addEventListener("click", openCmdPalette);
    document.getElementById("close-cmd-btn").addEventListener("click", closeCmdPalette);
    document.getElementById("cmd-input").addEventListener("input", function (e) { renderCmdResults(e.target.value); });

    document.getElementById("open-api-btn").addEventListener("click", openApiModal);
    document.getElementById("close-api-btn").addEventListener("click", function () { document.getElementById("api-modal").classList.remove("open"); });
    document.getElementById("api-save-btn").addEventListener("click", function () {
      var u = document.getElementById("api-url-inp").value.trim().replace(/\/$/, "");
      state.backendUrl = u;
      persist();
      var st = document.getElementById("api-status-msg");
      st.textContent = "Testing connection to " + u + "/api/health ...";
      fetch(u + "/api/health").then(function (r) { return r.json(); }).then(function (d) {
        st.style.color = "var(--win)";
        st.textContent = "Connected! Backend status: " + (d.status || "ok") + " (live API key configured: " + Boolean(d.api_key_set) + ").";
      }).catch(function () {
        st.style.color = "var(--draw)";
        st.textContent = "Saved URL, but could not reach backend right now. Site continues running offline using built-in 2026-27 dataset.";
      });
    });

    var cmdModalEl = document.getElementById("cmd-modal");
    var apiModalEl = document.getElementById("api-modal");
    if (cmdModalEl) cmdModalEl.addEventListener("click", function (ev) { if (ev.target === cmdModalEl) closeCmdPalette(); });
    if (apiModalEl) apiModalEl.addEventListener("click", function (ev) { if (ev.target === apiModalEl) apiModalEl.classList.remove("open"); });

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCmdPalette();
      } else if (e.key === "Escape") {
        closeCmdPalette();
        closeDrawer();
        if (apiModalEl) apiModalEl.classList.remove("open");
      }
    });

    // Matches filters (Core 3: ALL, PL, LL, UCL)
    document.querySelectorAll("[data-comp-pill]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.comp = b.getAttribute("data-comp-pill");
        state.page = 1;
        document.querySelectorAll("[data-comp-pill]").forEach(function (x) { x.classList.toggle("active", x === b); });
        updateRoundOptions();
        renderMatchesList();
      });
    });
    // High-Conviction Quick-Filters (Locks 65%+, Goals O2.5 60%+, BTTS Likely, Upset Watch)
    document.querySelectorAll("[data-qf-pill]").forEach(function (b) {
      b.addEventListener("click", function () {
        var val = b.getAttribute("data-qf-pill");
        state.quickFilter = (state.quickFilter === val && val !== "ALL") ? "ALL" : val;
        state.page = 1;
        document.querySelectorAll("[data-qf-pill]").forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-qf-pill") === state.quickFilter); });
        renderMatchesList();
      });
    });
    document.querySelectorAll("[data-sig-pill]").forEach(function (b) {
      b.addEventListener("click", function () {
        var val = b.getAttribute("data-sig-pill");
        state.signal = (state.signal === val && val !== "ALL") ? "ALL" : val;
        state.page = 1;
        document.querySelectorAll("[data-sig-pill]").forEach(function (x) { x.classList.toggle("active", x.getAttribute("data-sig-pill") === state.signal); });
        renderMatchesList();
      });
    });
    var searchTimer = null;
    var fSearchEl = document.getElementById("filter-search");
    if (fSearchEl) fSearchEl.addEventListener("input", function (e) {
      var v = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.search = v; state.page = 1; renderMatchesList(); }, 120);
    });
    var fClubEl = document.getElementById("filter-club");
    if (fClubEl) fClubEl.addEventListener("change", function (e) { state.clubFilter = e.target.value; state.page = 1; renderMatchesList(); });
    var fMonthEl = document.getElementById("filter-month");
    if (fMonthEl) fMonthEl.addEventListener("change", function (e) { state.monthFilter = e.target.value; state.page = 1; renderMatchesList(); });
    var fRoundEl = document.getElementById("filter-round");
    if (fRoundEl) fRoundEl.addEventListener("change", function (e) { state.roundFilter = e.target.value; state.page = 1; renderMatchesList(); });
    var mcSl = document.getElementById("v12-min-conf");
    if (mcSl) mcSl.addEventListener("input", function (e) { var lb = document.getElementById("v12-min-conf-val"); if (lb) lb.textContent = e.target.value + "%"; state.page = 1; renderMatchesList(); });

    // Table simulator bindings
    document.querySelectorAll("[data-sim-comp]").forEach(function (b) {
      b.addEventListener("click", function () { state.simComp = b.getAttribute("data-sim-comp"); renderTableView(); });
    });
    document.querySelectorAll("[data-sim-mode]").forEach(function (b) {
      b.addEventListener("click", function () { state.simMode = b.getAttribute("data-sim-mode"); renderTableView(); });
    });
    document.getElementById("sim-runs-select").addEventListener("change", function (e) { state.simRuns = Number(e.target.value); renderTableView(); });
    document.getElementById("btn-run-mc").addEventListener("click", function () {
      state.simMode = "monte";
      var bar = document.getElementById("mc-progress");
      var wrap = document.getElementById("mc-progress-wrap");
      wrap.style.display = "block";
      bar.style.width = "0%";
      ENG.runMonteCarloAsync(state.simComp, state.simRuns, state.overrides, function (p) {
        bar.style.width = Math.round(p * 100) + "%";
      }, function (res) {
        state.mcCache[state.simComp + "_" + state.simRuns] = res;
        wrap.style.display = "none";
        renderTableView();
      });
    });
    document.getElementById("btn-auto-mw").addEventListener("click", function () {
      var unplayed = DATA.fixtures.filter(function (f) { return f.comp === state.simComp && (state.simComp !== "UCL" || Number(f.round || 0) <= 8) && !state.overrides[f.id]; });
      if (!unplayed.length) return;
      var nextR = Math.min.apply(null, unplayed.map(function (f) { return f.round; }));
      unplayed.filter(function (f) { return f.round === nextR; }).forEach(function (fx) {
        var pred = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral), knockout: Boolean(fx.knockout), leg: fx.leg });
        state.overrides[fx.id] = { h: ENG.samplePoisson(pred.lh), a: ENG.samplePoisson(pred.la) };
      });
      state.mcCache = {};
      persist();
      renderTableView();
    });
    document.getElementById("btn-reset-ov").addEventListener("click", function () {
      Object.keys(state.overrides).forEach(function (k) {
        var f = getFixtureById(k);
        if (f && f.comp === state.simComp) delete state.overrides[k];
      });
      state.mcCache = {};
      persist();
      renderTableView();
    });
    document.getElementById("btn-export-csv").addEventListener("click", exportTableCSV);
    var expPredBtn = document.getElementById("v12-export-preds-btn");
    if (expPredBtn) expPredBtn.addEventListener("click", function () {
      var items = getFilteredFixtures();
      var csv = "Competition,Round,Date,Home,Away,HomeWinPct,DrawPct,AwayWinPct,ExpHomeGoals,ExpAwayGoals,Over25Pct,BTTSPct,TopScore\n" +
        items.map(function (fx) {
          var p = ENG.predictMatch(fx.home, fx.away, { comp: fx.comp, round: fx.round, neutral: Boolean(fx.neutral) });
          return [fx.comp, fx.round, fx.date, '"' + safeClub(fx.home).name + '"', '"' + safeClub(fx.away).name + '"',
            (p.pHome*100).toFixed(1), (p.pDraw*100).toFixed(1), (p.pAway*100).toFixed(1),
            p.lh.toFixed(2), p.la.toFixed(2), (p.overs.o25*100).toFixed(1), (p.btts*100).toFixed(1), p.topScore.label].join(",");
        }).join("\n");
      var blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a"); a.href = url; a.download = "pitchiq-upcoming-predictions.csv";
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
      if (window.PitchIQV8) window.PitchIQV8.toast("Exported " + items.length + " predictions to CSV", "ok");
    });
    var rndH2H = document.getElementById("h2h-random-btn");
    if (rndH2H) rndH2H.addEventListener("click", function () {
      var codes = Object.keys(DATA.clubs);
      var i1 = Math.floor(Math.random() * codes.length);
      var i2 = Math.floor(Math.random() * codes.length);
      while (i2 === i1) i2 = Math.floor(Math.random() * codes.length);
      state.h2hHome = codes[i1]; state.h2hAway = codes[i2];
      renderH2HView();
      if (window.PitchIQV8) window.PitchIQV8.toast("Random matchup: " + safeClub(state.h2hHome).short + " vs " + safeClub(state.h2hAway).short, "info");
    });

    // Club hub binding
    document.getElementById("club-hub-select").addEventListener("change", function (e) { state.selectedClub = e.target.value; renderClubsView(); });

    // Value lab bindings
    document.getElementById("val-fx-select").addEventListener("change", function (e) { state.valueFixtureId = e.target.value; renderValueView(); });
    document.getElementById("val-mkt-select").addEventListener("change", function (e) { state.valueMarket = e.target.value; renderValueView(); });
    document.getElementById("val-odds-inp").addEventListener("input", function (e) { state.valueBookOdds = e.target.value; renderValueView(); });
    document.getElementById("val-bank-inp").addEventListener("input", function (e) { state.valueBankroll = e.target.value; renderValueView(); });
    document.getElementById("val-kelly-sel").addEventListener("change", function (e) { state.valueKellyFrac = e.target.value; renderValueView(); });

    // H2H bindings
    document.getElementById("h2h-home-sel").addEventListener("change", function (e) { state.h2hHome = e.target.value; renderH2HView(); });
    document.getElementById("h2h-away-sel").addEventListener("change", function (e) { state.h2hAway = e.target.value; renderH2HView(); });
    document.getElementById("h2h-swap-btn").addEventListener("click", function () {
      var tmp = state.h2hHome; state.h2hHome = state.h2hAway; state.h2hAway = tmp; renderH2HView();
    });
    document.getElementById("h2h-neutral").addEventListener("change", function (e) { state.h2hNeutral = e.target.checked; renderH2HView(); });
    document.getElementById("h2h-weather").addEventListener("change", function (e) { state.h2hWeather = e.target.value; renderH2HView(); });
    document.getElementById("h2h-tempo").addEventListener("change", function (e) { state.h2hTempo = e.target.value; renderH2HView(); });
    ["h2h-hinj:h2hHomeInj", "h2h-ainj:h2hAwayInj", "h2h-hrest:h2hHomeRest", "h2h-arest:h2hAwayRest"].forEach(function (pair) {
      var sp = pair.split(":");
      document.getElementById(sp[0]).addEventListener("input", function (e) {
        state[sp[1]] = Number(e.target.value);
        document.getElementById(sp[0] + "-val").textContent = e.target.value + (sp[0].indexOf("inj") >= 0 ? "%" : " d");
        renderH2HView();
      });
    });

    // Hash change listener
    window.addEventListener("hashchange", function () {
      var h = window.location.hash.replace(/^#\/?/, "");
      if (h) setView(h, false);
    });
    var initHash = window.location.hash.replace(/^#\/?/, "");
    setView(initHash || "matches", false);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
