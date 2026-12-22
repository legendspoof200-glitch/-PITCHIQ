"""Optional PitchIQ FastAPI Live Proxy Server.

Keeps your API-Football key private on the server side and caches responses
to stay safely within the free tier (100 requests per day, 10 requests per minute).

Run locally:
    pip install -r requirements.txt
    set API_FOOTBALL_KEY=your_key_here   # Windows PowerShell: $env:API_FOOTBALL_KEY="your_key_here"
    uvicorn app:app --reload --port 8000
"""
import os
import time
from typing import Dict, Any, Tuple
import requests
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="PitchIQ Live Data Proxy", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

API_KEY = os.getenv("API_FOOTBALL_KEY", "").strip()
BASE_URL = "https://v3.football.api-sports.io"
CACHE_TTL_SECONDS = 900  # 15 minutes
_cache: Dict[str, Tuple[float, Any]] = {}


def cached_get(path: str, params: Dict[str, Any]) -> Any:
    if not API_KEY:
        raise HTTPException(status_code=503, detail="API_FOOTBALL_KEY environment variable is not set.")
    cache_key = f"{path}?{sorted(params.items())}"
    now = time.time()
    if cache_key in _cache:
        ts, payload = _cache[cache_key]
        if now - ts < CACHE_TTL_SECONDS:
            return {"cached": True, "data": payload}

    resp = requests.get(
        f"{BASE_URL}{path}",
        headers={"x-apisports-key": API_KEY},
        params=params,
        timeout=15,
    )
    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text[:300])
    payload = resp.json()
    _cache[cache_key] = (now, payload)
    return {"cached": False, "data": payload}


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "api_key_set": bool(API_KEY),
        "cache_entries": len(_cache),
    }


@app.get("/api/fixtures")
def get_fixtures(
    league: int = Query(..., description="39=Premier League, 140=La Liga, 2=Champions League"),
    season: int = Query(2026),
    next_n: int = Query(20, ge=1, le=50),
):
    return cached_get("/fixtures", {"league": league, "season": season, "next": next_n})


@app.get("/api/standings")
def get_standings(
    league: int = Query(..., description="39=Premier League, 140=La Liga, 2=Champions League"),
    season: int = Query(2026),
):
    return cached_get("/standings", {"league": league, "season": season})
