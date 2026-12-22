# PitchIQ v5 — Continuous Live Sync, Expanded FotMob Analysis & Thermal Heatmaps

Deploy-ready static website update grounded as of **22 December 2026** with **66 verified clubs**, **464 remaining upcoming fixtures**, **87 verified completed matches**, **61 profiled 2026–27 players**, **Thermal Canvas Pitch Heatmaps**, and a **3-tier Continuous Update Engine**.

## What Is Included in Update v5

- **Fresh 22 December 2026 Results & Standings (`js/data.js`)**: Ingested Chelsea 0–2 Aston Villa (Premier League Round 16) and Athletic Club 2–1 Real Betis (La Liga Round 17), updated league standings, club form, and Elo ratings, and updated remaining fixtures to 464.
- **87 Completed Matches (`js/fotmob-data.js`)**: Complete Matchweeks 15–16 of the Premier League (20 matches), Matchdays 15–17 of La Liga (31 matches), and Matchdays 5–6 of the UEFA Champions League (36 matches), with paginated FotMob Match Centre inspection.
- **61 Profiled Players & Thermal Heatmaps (`js/fotmob-data.js`, `js/fotmob-analysis.js`)**: Expanded across Premier League, La Liga, and Champions League leaders including Raphinha, Kylian Mbappé, Lamine Yamal, Erling Haaland, Alysson, Johan Manzambi, Bart Verbruggen, Nico Williams, Jan Oblak, Álvaro Valles, Aurélien Tchouaméni, and more.
- **Continuous Auto-Update & Data Feeder (`js/live-sync.js`)**:
  1. **Zero-Key Live Auto-Sync (works on Netlify Drop)**: Click **Live Sync & Feed** in the header to sync completed results from public ESPN football scoreboards, toggle automatic polling every 5 / 15 / 30 minutes, or enable auto-sync on every page load.
  2. **Built-in Match, Player & JSON Feeder**: Feed newly finished matches, add/update players, or bulk-import JSON update packs right inside the website (persisted in `localStorage` with one-click JSON snapshot export).
  3. **Netlify Serverless Function (`netlify/functions/live-sync.js`) + GitHub Actions Auto-Updater (`.github/workflows/daily-data-sync.yml` + `scripts/auto_update_data.py`)**: If you connect this folder to GitHub + Netlify, GitHub Actions automatically fetches fresh match results every 6 hours and triggers a live Netlify redeploy with zero manual work.
- **Network-First Service Worker (`sw.js`, `pitchiq-v5`)**: Ensures future updates pushed to Netlify load immediately while keeping full offline support.

## Deploy Update to Netlify Drop

1. Extract `pitchiq-website-v5-continuous-update.zip`.
2. Open your PitchIQ site in Netlify -> **Deploys** (or visit `https://app.netlify.com/drop`).
3. Drag and drop the extracted `pitchiq-website` folder onto the upload zone.
