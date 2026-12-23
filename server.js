import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const ALLOWED_LEAGUES = new Set([
  "eng.1",
  "esp.1",
  "uefa.champions",
]);
const API_FOOTBALL_KEY = (process.env.API_FOOTBALL_KEY || "").trim();
const API_FOOTBALL_BASE_URL = "https://v3.football.api-sports.io";
const CACHE_TTL_MS = 15 * 60 * 1000;
const apiCache = new Map();

async function handleLiveSyncProxy(req, res) {
  const rawLeague = String(req.query.league || "eng.1");
  const league = rawLeague.replace(/[^a-z0-9.]/gi, "");
  const dates = String(req.query.dates || "").replace(/[^0-9-]/g, "");
  const eventId = String(req.query.event || "").replace(/[^0-9]/g, "");

  if (!ALLOWED_LEAGUES.has(league)) {
    return res.status(400).json({ error: "Unsupported league" });
  }

  const upstreamUrl = eventId
    ? `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/summary?event=${eventId}`
    : `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard${dates ? `?dates=${dates}` : ""}`;

  try {
    const upstreamResp = await fetch(upstreamUrl, {
      headers: { "User-Agent": "PitchIQ-LiveSync/6.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!upstreamResp.ok) {
      return res.status(upstreamResp.status).json({ error: "Upstream feed error" });
    }
    const text = await upstreamResp.text();
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(200).send(text);
  } catch (err) {
    return res.status(502).json({ error: err?.message || "Live sync proxy failed" });
  }
}

async function cachedApiFootballGet(apiPath, params) {
  if (!API_FOOTBALL_KEY) {
    const error = new Error("API_FOOTBALL_KEY environment variable is not set.");
    error.statusCode = 503;
    throw error;
  }

  const query = new URLSearchParams(
    Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, String(v)])
  );
  const cacheKey = `${apiPath}?${query.toString()}`;
  const now = Date.now();
  const cached = apiCache.get(cacheKey);
  if (cached && now - cached.ts < CACHE_TTL_MS) {
    return { cached: true, data: cached.payload };
  }

  const resp = await fetch(`${API_FOOTBALL_BASE_URL}${apiPath}?${query.toString()}`, {
    headers: { "x-apisports-key": API_FOOTBALL_KEY },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const detail = (await resp.text()).slice(0, 300);
    const error = new Error(detail || "Upstream API error");
    error.statusCode = resp.status;
    throw error;
  }

  const payload = await resp.json();
  apiCache.set(cacheKey, { ts: now, payload });
  return { cached: false, data: payload };
}

// Live sync proxy (matches both Netlify function path and custom backend path)
app.get("/.netlify/functions/live-sync", handleLiveSyncProxy);
app.get("/api/live-sync", handleLiveSyncProxy);

// Optional API-Football proxy endpoints (ported from backend/app.py)
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    api_key_set: Boolean(API_FOOTBALL_KEY),
    cache_entries: apiCache.size,
  });
});

app.get("/api/fixtures", async (req, res) => {
  const league = Number(req.query.league);
  const season = Number(req.query.season || 2026);
  const nextN = Math.max(1, Math.min(50, Number(req.query.next_n || 20)));
  if (!Number.isFinite(league)) {
    return res.status(400).json({ error: "Invalid league parameter" });
  }
  try {
    const result = await cachedApiFootballGet("/fixtures", {
      league,
      season: Number.isFinite(season) ? season : 2026,
      next: Number.isFinite(nextN) ? nextN : 20,
    });
    return res.json(result);
  } catch (err) {
    return res.status(err.statusCode || 502).json({ error: err.message });
  }
});

app.get("/api/standings", async (req, res) => {
  const league = Number(req.query.league);
  const season = Number(req.query.season || 2026);
  if (!Number.isFinite(league)) {
    return res.status(400).json({ error: "Invalid league parameter" });
  }
  try {
    const result = await cachedApiFootballGet("/standings", {
      league,
      season: Number.isFinite(season) ? season : 2026,
    });
    return res.json(result);
  } catch (err) {
    return res.status(err.statusCode || 502).json({ error: err.message });
  }
});

// Block direct HTTP access to internal/server files
const BLOCKED_PREFIXES = [
  "/.env",
  "/.git",
  "/.github",
  "/backend",
  "/netlify",
  "/scripts",
  "/server.js",
  "/package.json",
  "/package-lock.json",
  "/node_modules",
];
app.use((req, res, next) => {
  const reqPath = req.path.toLowerCase();
  if (BLOCKED_PREFIXES.some((prefix) => reqPath === prefix || reqPath.startsWith(`${prefix}/`))) {
    return res.status(404).end();
  }
  return next();
});

// Security headers (matching original netlify.toml / vercel.json)
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Serve static assets from repository root
app.use(
  express.static(__dirname, {
    index: "index.html",
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}js${path.sep}`) && filePath.includes("data")) {
        res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
      }
    },
  })
);

// SPA fallback to index.html for extension-less GET routes
app.get("/{*splat}", (req, res) => {
  if (path.extname(req.path)) {
    return res.status(404).end();
  }
  return res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`PitchIQ server listening at http://${HOST}:${PORT}`);
});
