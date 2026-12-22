# PitchIQ Version 9 — Clean Broadcast Suite & 22 Total Pro Features

Complete static football prediction & analytics site grounded as of **22 December 2026** (**66 verified clubs**, **464 upcoming fixtures**, **87 completed matches**, **61 profiled players**, **Intelligence Engine v3**, and **autonomous 6-hour GitHub Actions syncing**).

## Version 9 UI Declutter Overhaul
- Replaced chunky 4-card KPI walls on **Matches**, **Past**, and **Players** with sleek single-line inline metric ribbons.
- Collapsed secondary panels on **Matches** (`Insights`, `Marquee`, `Thrillers`, `My Picks`) behind clean toggle pills so fixtures and the Match Inspector open immediately above the fold.
- Hidden the empty Favorites banner until a club is actually pinned.
- Replaced the stacked filter block with a compact primary row + expandable **Filters** panel + saved preset chips.
- Split **Clubs** into 5 crisp sub-tabs (`Overview`, `Trends & Fatigue`, `Tactical Matrix`, `Run-In`, `Power Rankings`) instead of 6 vertically stacked cards.
- Softened borders, flattened card elevation, unified scrollbar styling, and shortened Match Inspector tab labels (`Brief`, `Markets`, `What-If`, `Heatmap`, `Stats`, `HT/FT`, `Why`, `Mods`).

## 7 New Version 9 Features
1. **AI Scout Briefing (`Brief` tab)** — Automatically loads `./ai-briefings.json` when populated by an optional free Groq GitHub Actions bot, and always provides an instant stats-grounded tactical scouting read offline.
2. **You vs. PitchIQ AI Score Predictor Game (`Brief` -> `Lock Pick` & `My Picks`)** — Lock scoreline predictions (3 points exact score, 1 point right result) that auto-grade as completed matches sync and track your score against Ensemble v3.
3. **Single-Match What-If Monte Carlo Simulator (`What-If` tab)** — 1,000 live Poisson draws producing a goal-margin distribution chart, average first-goal minute, and a **Simulate Kickoff** roll.
4. **Match-by-Match Form & Expected Goals Trend (`Clubs` -> `Trends & Fatigue`)** — Bar + line SVG showing actual goal margin vs expected goal margin per match with click-through to full match reports.
5. **Player Efficiency Scatter Matrix (`Players` -> `Efficiency Matrix`)** — Interactive scatter plotting all outfield players across selectable per-season and per-90 axes (`Goals vs xG`, `Assists vs xA`, `Shots/90`, `Key Passes/90`, `Pass %`, `Rating`).
6. **Saved Filter Presets (`Matches` -> `Save`)** — Store custom competition, signal, club, round, and search combinations as one-click chips in `localStorage`.
7. **Matchweek Thrillers & Clean-Sheet Board + Markdown/CSV Export (`Matches` -> `Thrillers`)** — Ranks any round by expected total goals, clean-sheet odds, and Elo mismatch with one-click Markdown table copy and CSV download.
