# PitchIQ Version 6 — Smarter Adaptive Predictor & Autonomous Continuous Updater

Complete static website grounded as of **22 December 2026** with **66 verified clubs**, **464 upcoming fixtures**, **87 verified completed matches**, **61 profiled 2026–27 players**, **Intelligence Engine v2**, **Thermal Pitch Heatmaps**, and **full autonomous GitHub Actions syncing**.

## What Is New in Version 6

1. **Backward + Forward Schedule Sync (`scripts/auto_update_data.py` & `js/live-sync.js`)**
   - Scans **14 days backward** for finished scores and **60 days forward** for newly scheduled fixtures, including **UEFA Champions League Knockout Play-offs (draw 29 January 2027)**, **Round of 16 (draw 26 February 2027)**, **Quarter-finals**, **Semi-finals**, and the **Final (5 June 2027, Madrid)**.
   - Converts kickoff times automatically to Indian Standard Time (`UTC+5:30`) and keeps rescheduled matches updated in place.
   - Filters knockout rounds (`round <= 8`) out of the 36-team Champions League League Phase Table Simulator and auto-simulate button.
2. **Deep Match Details, Goalscorers, Starting Eleven Lineups & Player Tallies**
   - Fetches ESPN's public match summary endpoint (`/summary?event={id}`) for boxscore stats, chronological goalscorers, yellow/red cards, real starting eleven formations, and ratings.
   - Updates cumulative player season totals inside `js/fotmob-data.js` without double-counting (`syncedEventIds`) and auto-profiles new goalscorers/assisters with tactical zone heatmaps.
3. **Off-Season 60-Day GitHub Keepalive (`data-heartbeat.json`)**
   - Refreshes `data-heartbeat.json` once every **35 quiet days** during summer off-seasons so GitHub does not pause the scheduled 6-hour workflow.
4. **Intelligence Engine v2 (`js/engine.js`)**
   - Recency-weighted, opponent-adjusted club strength using `0.65 * Expected Goals + 0.35 * goals` with exponential time decay and Empirical Bayes shrinkage.
   - Club-specific home-fortress advantage, capped Head-to-Head psychological factor, competition-specific Dixon-Coles correlation (`rho`), knockout **Chance to Advance** estimates, **"Why This Pick?"** factor breakdown tab, and a live **Walk-Forward Backtest & Calibration** dashboard.
   - Network-First Service Worker bumped to `pitchiq-v6`.

## Upload to GitHub Pages (or Cloudflare Pages / Netlify)

Upload the contents **inside** `pitchiq-website` directly to the top level of your repository (and update `.github/workflows/daily-data-sync.yml` manually in GitHub because browsers skip dot-folders during drag-and-drop uploads).
