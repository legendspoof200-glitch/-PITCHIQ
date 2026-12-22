"""PitchIQ v6 Autonomous Continuous Football Data Updater.

Automates every 6 hours via GitHub Actions:
1. Scans 14 days backward (completed matches) and 60 days forward (upcoming fixtures,
   including newly drawn UEFA Champions League Knockout Play-offs, Round of 16,
   Quarter-finals, Semi-finals, and the Final).
2. Fetches ESPN's public match summary endpoint (/summary?event={id}) for newly completed
   matches (and backfills up to 12 older matches lacking lineups per run) to extract
   boxscore stats, goalscorers, yellow/red cards, starting eleven formations, and ratings.
3. Updates cumulative player season totals inside js/fotmob-data.js without double-counting
   (guarded by syncedEventIds) and auto-profiles new scorers/assisters with tactical zones.
4. Retunes club Elo ratings (margin-of-victory weighted), 5-match form strings, and gently
   updates attXG / defXG priors in js/data.js.
5. Defeats GitHub's 60-day inactivity auto-disable during summer off-seasons by refreshing
   data-heartbeat.json once every 35 quiet days.
"""
import datetime
import json
import math
import os
import re
import time
import unicodedata
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_JS = os.path.join(ROOT, "js", "data.js")
FOTMOB_JS = os.path.join(ROOT, "js", "fotmob-data.js")
HEARTBEAT_JSON = os.path.join(ROOT, "data-heartbeat.json")

LEAGUES = [
    ("PL", "eng.1"),
    ("LL", "esp.1"),
    ("BL", "ger.1"),
    ("SA", "ita.1"),
    ("L1", "fra.1"),
    ("UCL", "uefa.champions"),
    ("UEL", "uefa.europa"),
    ("FAC", "eng.fa"),
    ("CDR", "esp.copa_del_rey"),
    ("EFL", "eng.league_cup"),
    ("DFB", "ger.dfb_pokal"),
    ("CIT", "ita.coppa_italia"),
    ("CDF", "fra.coupe_de_france"),
    ("UECL", "uefa.europa.conf"),
    ("SCE", "esp.super_cup"),
]

NAME_ALIASES = {
    "man city": "MCI", "manchester city": "MCI", "man utd": "MUN", "man united": "MUN",
    "manchester united": "MUN", "tottenham": "TOT", "spurs": "TOT", "tottenham hotspur": "TOT",
    "nottm forest": "NFO", "nottingham forest": "NFO", "brighton": "BHA",
    "brighton & hove albion": "BHA", "brighton and hove albion": "BHA",
    "newcastle": "NEW", "newcastle united": "NEW", "leeds": "LEE", "leeds united": "LEE",
    "hull": "HUL", "hull city": "HUL", "coventry": "COV", "coventry city": "COV",
    "ipswich": "IPS", "ipswich town": "IPS", "bournemouth": "BOU", "afc bournemouth": "BOU",
    "athletic bilbao": "ATH", "athletic club": "ATH", "atletico madrid": "ATM",
    "atletico de madrid": "ATM", "betis": "BET", "real betis": "BET",
    "alaves": "ALA", "deportivo alaves": "ALA", "deportivo la coruna": "DEP",
    "deportivo a coruna": "DEP", "racing santander": "RAC", "real racing club": "RAC",
    "celta vigo": "CEL", "celta": "CEL", "malaga": "MAL", "psg": "PSG",
    "paris saint-germain": "PSG", "paris sg": "PSG", "inter": "INT", "inter milan": "INT",
    "internazionale": "INT", "bayern munich": "BAY", "fc bayern munich": "BAY",
    "bayern": "BAY", "bayern munchen": "BAY", "fc bayern munchen": "BAY", "real betis balompie": "BET", "deportivo a coruna": "DEP", "rc deportivo a coruna": "DEP", "club brugge kv": "BRU", "paris saint germain": "PSG", "dortmund": "BVB", "borussia dortmund": "BVB",
    "sporting cp": "SCP", "sporting lisbon": "SCP", "bodo/glimt": "BOD",
    "fk bodo/glimt": "BOD", "slavia prague": "SLA", "sk slavia prague": "SLA",
    "slovan bratislava": "SLB", "sk slovan bratislava": "SLB", "fenerbahce": "FEN",
    "shakhtar": "SHK", "shakhtar donetsk": "SHK", "leipzig": "RBL", "rb leipzig": "RBL",
    "lille": "LIL", "losc lille": "LIL", "como": "COM", "como 1907": "COM",
    "psv": "PSV", "psv eindhoven": "PSV", "lens": "LEN", "rc lens": "LEN",
    "roma": "ROM", "as roma": "ROM", "napoli": "NAP", "ssc napoli": "NAP",
    "porto": "POR", "fc porto": "POR", "stuttgart": "STU", "vfb stuttgart": "STU",
    "sabah": "SAB", "sabah fk": "SAB", "viking": "VIK", "viking fk": "VIK",
    "aek athens": "AEK", "feyenoord": "FEY", "club brugge": "BRU", "galatasaray": "GAL",
    "lask": "LAS", "bayer leverkusen": "B04", "bayer 04 leverkusen": "B04", "eintracht frankfurt": "FRA", "frankfurt": "FRA", "ac milan": "MIL", "milan": "MIL", "juventus": "JUV", "atalanta": "ATA", "as monaco": "MON", "monaco": "MON", "marseille": "OM", "olympique de marseille": "OM", "lyon": "OL", "olympique lyonnais": "OL",
}


def fold_ascii(text):
    norm = unicodedata.normalize("NFD", str(text or ""))
    return "".join(ch for ch in norm if unicodedata.category(ch) != "Mn").replace("ø", "o").replace("Ø", "O").lower().strip()


def load_js_json(path):
    with open(path, "r", encoding="utf-8") as f:
        txt = f.read()
    return json.loads(txt[txt.index("{"):txt.rindex("}") + 1])


def save_js_json(path, header, var_name, obj):
    with open(path, "w", encoding="utf-8") as f:
        f.write(f"/* {header} */\nwindow.{var_name} = ")
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")


def fetch_json(url, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "PitchIQ-AutoUpdater/6.0"})
            with urllib.request.urlopen(req, timeout=22) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            if attempt == retries - 1:
                raise exc
            time.sleep(1.5 * (attempt + 1))
    return {}


def match_club_code(clubs, raw_name):
    if not raw_name:
        return None
    s = str(raw_name).strip()
    up = s.upper()
    if up in clubs:
        return up
    low = fold_ascii(s)
    if low in NAME_ALIASES:
        return NAME_ALIASES[low]
    cleaned = re.sub(r"\b(f\.?c\.?|a\.?f\.?c\.?|s\.?k\.?|c\.?f\.?|r\.?c\.?d?\.?|c\.?a\.?|u\.?d\.?|s\.?s\.?c\.?|k\.?v\.?)\b", "", low)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if cleaned in NAME_ALIASES:
        return NAME_ALIASES[cleaned]
    for code, info in clubs.items():
        if fold_ascii(info["name"]) == low or fold_ascii(info["short"]) == low:
            return code
    for code, info in clubs.items():
        fn = fold_ascii(info["name"])
        fs = fold_ascii(info["short"])
        if cleaned and (cleaned in fn or (len(fs) >= 4 and fs in cleaned)):
            return code
    return None


def to_ist_date_and_time(iso_str, fallback_date):
    try:
        dt_utc = datetime.datetime.strptime(iso_str[:16], "%Y-%m-%dT%H:%M")
        dt_ist = dt_utc + datetime.timedelta(hours=5, minutes=30)
        return dt_ist.strftime("%Y-%m-%d"), dt_ist.strftime("%H:%M")
    except Exception:
        return str(fallback_date), "01:30"


def infer_round(comp, ev, date_str):
    week_num = (ev.get("week") or {}).get("number")
    if comp != "UCL":
        return int(week_num or 17)
    # Verified 2026-27 UEFA Champions League knockout schedule:
    # KO Play-offs: 16-17 & 23-24 Feb 2027 | Round of 16: 9-10 & 16-17 Mar 2027
    # Quarter-finals: 6-7 & 13-14 Apr 2027 | Semi-finals: 27-28 Apr & 4-5 May 2027
    # Final: 5 Jun 2027 (Estadio Metropolitano, Madrid)
    if date_str >= "2027-05-25":
        return 13
    if date_str >= "2027-04-22":
        return 12
    if date_str >= "2027-04-01":
        return 11
    if date_str >= "2027-03-01":
        return 10
    if date_str >= "2027-02-05":
        return 9
    return int(week_num or 7)


def infer_knockout_leg(comp, rnd, date_str):
    if comp != "UCL" or rnd < 9:
        return 0
    if rnd == 9:
        return 1 if date_str <= "2027-02-20" else 2
    if rnd == 10:
        return 1 if date_str <= "2027-03-13" else 2
    if rnd == 11:
        return 1 if date_str <= "2027-04-10" else 2
    if rnd == 12:
        return 1 if date_str <= "2027-05-01" else 2
    return 0


def parse_formation_coords(formation_str, starters, is_home):
    default_lines = [4, 3, 3]
    if formation_str:
        nums = [int(x) for x in re.findall(r"\d+", formation_str) if x.isdigit() and 1 <= int(x) <= 6]
        if sum(nums) == 10 and 2 <= len(nums) <= 5:
            default_lines = nums

    n_lines = len(default_lines)
    slots = [("GK", 10 if is_home else 90, 50)]
    for li, count in enumerate(default_lines):
        frac = (li + 1) / (n_lines + 0.65)
        x_home = round(18 + frac * 68)
        x = x_home if is_home else (100 - x_home)
        for j in range(count):
            y = 50 if count == 1 else round(16 + (j / (count - 1)) * 68)
            if not is_home:
                y = 100 - y
            pos_tag = "DEF" if li == 0 else ("FW" if li == n_lines - 1 else "MID")
            slots.append((pos_tag, x, y))

    xi = []
    for idx, st in enumerate(starters[:11]):
        slot_pos, sx, sy = slots[idx] if idx < len(slots) else ("MID", 50, 50)
        ath = st.get("athlete") or {}
        name = ath.get("shortName") or ath.get("displayName") or f"Player #{idx + 1}"
        full_name = ath.get("displayName") or name
        pos_abbr = ((st.get("position") or {}).get("abbreviation") or slot_pos).upper()
        xi.append({
            "name": name,
            "fullName": full_name,
            "pos": pos_abbr,
            "bucket": "GK" if ("GK" in pos_abbr or idx == 0) else slot_pos,
            "jersey": int(st.get("jersey") or (idx + 1)) if str(st.get("jersey") or "").isdigit() else (idx + 1),
            "x": sx,
            "y": sy,
            "r": 7.0,
        })
    return xi


def map_pos_bucket(abbr):
    a = (abbr or "").upper()
    if a in ("G", "GK", "GOALKEEPER"):
        return "GK"
    if any(k in a for k in ("D", "CB", "LB", "RB", "WB", "SW", "FB")):
        return "DEF"
    if any(k in a for k in ("F", "ST", "CF", "LW", "RW", "W", "SS")):
        return "FW"
    return "MID"


def default_zones_for_bucket(bucket, flank=0.5):
    yc = 50 if flank == 0.5 else (20 if flank < 0.35 else 80)
    if bucket == "GK":
        return [{"x": 8, "y": 50, "sx": 4, "sy": 10, "w": 1.5, "t": "def"}, {"x": 16, "y": 50, "sx": 6, "sy": 15, "w": 1.0, "t": "prog"}]
    if bucket == "DEF":
        return [{"x": 34, "y": yc, "sx": 14, "sy": 14, "w": 1.45, "t": "def"}, {"x": 52, "y": yc, "sx": 14, "sy": 13, "w": 1.2, "t": "prog"}, {"x": 20, "y": 48, "sx": 10, "sy": 14, "w": 1.1, "t": "def"}]
    if bucket == "MID":
        return [{"x": 56, "y": yc, "sx": 15, "sy": 15, "w": 1.4, "t": "prog"}, {"x": 72, "y": yc, "sx": 12, "sy": 14, "w": 1.2, "t": "attack"}, {"x": 40, "y": yc, "sx": 13, "sy": 14, "w": 1.0, "t": "def"}]
    return [{"x": 86, "y": yc, "sx": 8, "sy": 12, "w": 1.5, "t": "attack"}, {"x": 73, "y": yc, "sx": 12, "sy": 13, "w": 1.25, "t": "attack"}, {"x": 58, "y": yc, "sx": 11, "sy": 13, "w": 0.8, "t": "prog"}]


def extract_stat_value(stat_list, target_names):
    for st in stat_list or []:
        if (st.get("name") or "").lower() in target_names:
            raw = str(st.get("displayValue") or st.get("value") or "").replace("%", "").strip()
            try:
                return float(raw)
            except ValueError:
                return None
    return None


def slugify_player_id(name):
    return re.sub(r"[^a-z0-9]+", "_", fold_ascii(name)).strip("_")


def fetch_and_parse_summary(league_slug, event_id, home_code, away_code, hs, as_, clubs):
    url = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{league_slug}/summary?event={event_id}"
    summary = fetch_json(url)
    if not summary:
        return None

    hc, ac = clubs[home_code], clubs[away_code]

    box_teams = (summary.get("boxscore") or {}).get("teams") or []
    h_stats_raw, a_stats_raw = [], []
    for bt in box_teams:
        ha = (bt.get("homeAway") or "").lower()
        if ha == "home":
            h_stats_raw = bt.get("statistics") or []
        elif ha == "away":
            a_stats_raw = bt.get("statistics") or []
        else:
            tname = ((bt.get("team") or {}).get("displayName") or "")
            if match_club_code(clubs, tname) == home_code:
                h_stats_raw = bt.get("statistics") or []
            else:
                a_stats_raw = bt.get("statistics") or []

    def pick_pair(names, fallback_h, fallback_a, is_int=True):
        vh = extract_stat_value(h_stats_raw, names)
        va = extract_stat_value(a_stats_raw, names)
        rh = fallback_h if vh is None else (int(round(vh)) if is_int else round(vh, 1))
        ra = fallback_a if va is None else (int(round(va)) if is_int else round(va, 1))
        return [rh, ra]

    def_poss_h = max(32, min(70, round(hc["poss"] + (50 - ac["poss"]) * 0.5 + 2)))
    poss = pick_pair({"possessionpct", "possession"}, def_poss_h, 100 - def_poss_h)
    shots = pick_pair({"totalshots", "shots"}, max(hs + 3, 9), max(as_ + 2, 7))
    sot = pick_pair({"shotsontarget", "sog"}, hs + 2, as_ + 1)
    corners = pick_pair({"woncorners", "corners"}, max(2, round(poss[0] / 10)), max(2, round(poss[1] / 10)))
    fouls = pick_pair({"foulscommitted", "fouls"}, 11, 12)
    saves = pick_pair({"saves"}, max(0, sot[1] - as_), max(0, sot[0] - hs))
    tackles = pick_pair({"tackleswon", "effectiveclearances"}, 17, 17)
    passes = pick_pair({"accuratepasses", "totalpasses"}, round(poss[0] * 7.8), round(poss[1] * 7.8))
    pass_acc = pick_pair({"passpct", "passaccuracy"}, min(93, max(73, round(74 + poss[0] * 0.23))), min(93, max(72, round(74 + poss[1] * 0.23))))

    xg_h = round(max(0.28, hs * 0.48 + sot[0] * 0.14 + (shots[0] - sot[0]) * 0.045), 2)
    xg_a = round(max(0.24, as_ * 0.48 + sot[1] * 0.14 + (shots[1] - sot[1]) * 0.045), 2)

    events = []
    scorer_goals = {}
    scorer_assists = {}
    yellow_cards = set()
    red_cards = set()
    shots_arr = []

    for ke in (summary.get("keyEvents") or []):
        etype = ((ke.get("type") or {}).get("text") or "").lower()
        minute = ((ke.get("clock") or {}).get("displayValue") or "").strip() or "45'"
        team_name = ((ke.get("team") or {}).get("displayName") or "")
        t_code = match_club_code(clubs, team_name)
        side = "home" if t_code == home_code else ("away" if t_code == away_code else "home")
        parts = ke.get("participants") or []
        player_name = ((parts[0].get("athlete") or {}).get("displayName") if parts else "") or ke.get("shortText") or "Match Event"
        text_desc = ke.get("text") or ke.get("shortText") or etype.title()

        if "goal" in etype or ke.get("scoringPlay"):
            events.append({"min": minute, "team": side, "type": "goal", "player": player_name, "detail": text_desc[:90]})
            scorer_goals[fold_ascii(player_name)] = scorer_goals.get(fold_ascii(player_name), 0) + 1
            if "own goal" not in etype and len(parts) > 1:
                ast_name = ((parts[1].get("athlete") or {}).get("displayName") or "")
                if ast_name:
                    scorer_assists[fold_ascii(ast_name)] = scorer_assists.get(fold_ascii(ast_name), 0) + 1
            shots_arr.append({
                "x": 88 if "penalty" in etype else 85 + (len(shots_arr) % 7),
                "y": 50 if "penalty" in etype else 36 + (len(shots_arr) % 5) * 7,
                "xg": 0.78 if "penalty" in etype else 0.34,
                "team": side, "player": player_name, "min": minute, "out": "goal"
            })
        elif "red card" in etype:
            events.append({"min": minute, "team": side, "type": "card", "player": player_name, "detail": "Red card — " + text_desc[:60]})
            red_cards.add(fold_ascii(player_name))
        elif "yellow card" in etype:
            events.append({"min": minute, "team": side, "type": "card", "player": player_name, "detail": "Yellow card"})
            yellow_cards.add(fold_ascii(player_name))

    if not events and (hs + as_ == 0):
        events.append({"min": "90'", "team": "home", "type": "save", "player": "Full Time", "detail": "Goalless draw — defences dominated"})

    rosters = summary.get("rosters") or []
    home_form, away_form = "4-3-3", "4-3-3"
    home_xi, away_xi = [], []

    for r_obj in rosters:
        ha = (r_obj.get("homeAway") or "").lower()
        t_code = match_club_code(clubs, ((r_obj.get("team") or {}).get("displayName") or ""))
        is_home = (ha == "home") or (t_code == home_code)
        formation = r_obj.get("formation") or "4-3-3"
        starters = [p for p in (r_obj.get("roster") or []) if p.get("starter")]
        parsed_xi = parse_formation_coords(formation, starters, is_home)
        if is_home:
            home_form = formation
            home_xi = parsed_xi
        else:
            away_form = formation
            away_xi = parsed_xi

    for xi_list, won, drew, clean_sheet in ((home_xi, hs > as_, hs == as_, as_ == 0), (away_xi, as_ > hs, hs == as_, hs == 0)):
        for pl in xi_list:
            nm = fold_ascii(pl["fullName"])
            r = 6.9 if won else (6.5 if drew else 6.1)
            r += scorer_goals.get(nm, 0) * 0.9
            r += scorer_assists.get(nm, 0) * 0.55
            if clean_sheet and pl["bucket"] in ("GK", "DEF"):
                r += 0.55
            if nm in yellow_cards:
                r -= 0.25
            if nm in red_cards:
                r -= 1.35
            pl["r"] = round(max(4.5, min(9.8, r)), 1)

    return {
        "stats": {
            "poss": poss, "xg": [xg_h, xg_a], "xgot": [round(xg_h * 1.04, 2), round(xg_a * 1.04, 2)],
            "shots": shots, "sot": sot, "bigChances": [max(hs, round(xg_h * 1.3)), max(as_, round(xg_a * 1.3))],
            "passes": passes, "passAcc": pass_acc, "corners": corners,
            "tackles": tackles, "fouls": fouls, "saves": saves
        },
        "events": events, "shots": shots_arr,
        "homeForm": home_form, "awayForm": away_form, "homeXI": home_xi, "awayXI": away_xi,
        "scorerGoals": scorer_goals, "scorerAssists": scorer_assists,
        "yellowCards": yellow_cards, "redCards": red_cards,
        "syncedDetail": True, "xgSource": "estimated"
    }


def merge_players_from_match(fm_players, club_code, comp, xi_list, scorer_goals, scorer_assists, player_by_key):
    for pl in xi_list:
        full_name = pl.get("fullName") or pl["name"]
        nf = fold_ascii(full_name)
        key = (nf, club_code)
        g = scorer_goals.get(nf, 0)
        a = scorer_assists.get(nf, 0)
        bucket = pl.get("bucket") or map_pos_bucket(pl.get("pos"))

        if key in player_by_key:
            ex = player_by_key[key]
            ex["apps"] = int(ex.get("apps", 0)) + 1
            ex["mins"] = int(ex.get("mins", 0)) + 78
            ex["goals"] = int(ex.get("goals", 0)) + g
            ex["npg"] = int(ex.get("npg", 0)) + g
            ex["assists"] = int(ex.get("assists", 0)) + a
            old_r = float(ex.get("rating", 7.4))
            ex["rating"] = round((old_r * max(1, ex["apps"] - 1) + pl["r"]) / max(1, ex["apps"]), 2)
            if comp not in ex.get("comps", []):
                ex.setdefault("comps", []).append(comp)
            pl["pid"] = ex["id"]
        elif g > 0 or a > 0:
            pid = slugify_player_id(full_name + "_" + club_code.lower())
            flank = 0.5 if 33 < pl["y"] < 66 else (0.2 if pl["y"] <= 33 else 0.8)
            new_p = {
                "id": pid, "name": full_name, "club": club_code, "comp": comp, "comps": [comp],
                "pos": bucket, "role": f"Auto-Tracked {bucket}", "num": pl.get("jersey", 10),
                "age": 25, "nat": "Auto-Synced", "rating": pl["r"],
                "apps": 1, "mins": 85, "goals": g, "npg": g, "assists": a,
                "xg": round(max(0.25, g * 0.72), 2), "xa": round(max(0.15, a * 0.7), 2),
                "shots90": 2.6 if bucket == "FW" else 1.5, "sot90": 1.2 if bucket == "FW" else 0.7,
                "keyPasses90": 1.8 if a > 0 else 1.1, "passAcc": 84.0,
                "dribbles90": 2.1, "defActions90": 7.5 if bucket == "DEF" else 3.4,
                "topSpeed": 33.0,
                "compBreakdown": f"Auto-synced from {comp} live feed ({g}G, {a}A recorded)",
                "radar": [min(99, 76 + g * 5), min(99, 76 + a * 6), 80, 78, 86 if bucket == "DEF" else 58, round(min(96, pl["r"] * 10.5))],
                "zones": default_zones_for_bucket(bucket, flank),
                "autoSynced": True, "heatmapSource": "tactical-zone-estimate"
            }
            fm_players.append(new_p)
            player_by_key[key] = new_p
            pl["pid"] = pid


def update_club_elo_and_form(clubs, comp, home_code, away_code, hs, as_, xg_h, xg_a):
    h, a = clubs[home_code], clubs[away_code]
    k = 28 if comp == "UCL" else 22
    exp_h = 1.0 / (1.0 + 10.0 ** ((a["elo"] - (h["elo"] + 45)) / 400.0))
    act_h = 1.0 if hs > as_ else (0.5 if hs == as_ else 0.0)
    gd = abs(hs - as_)
    mov = 1.0 if gd <= 1 else (1.5 if gd == 2 else (1.75 + (gd - 3) * 0.125))
    delta = round(k * mov * (act_h - exp_h))
    h["elo"] = int(h["elo"] + delta)
    a["elo"] = int(a["elo"] - delta)

    h["form"] = (h["form"][1:] + ("W" if hs > as_ else ("D" if hs == as_ else "L")))
    a["form"] = (a["form"][1:] + ("W" if as_ > hs else ("D" if as_ == hs else "L")))

    alpha = 0.07
    perf_h = 0.65 * xg_h + 0.35 * hs
    perf_a = 0.65 * xg_a + 0.35 * as_
    h["attXG"] = round(max(0.55, min(3.6, h["attXG"] * (1 - alpha) + perf_h * alpha)), 2)
    h["defXG"] = round(max(0.55, min(3.2, h["defXG"] * (1 - alpha) + perf_a * alpha)), 2)
    a["attXG"] = round(max(0.55, min(3.6, a["attXG"] * (1 - alpha) + perf_a * alpha)), 2)
    a["defXG"] = round(max(0.55, min(3.2, a["defXG"] * (1 - alpha) + perf_h * alpha)), 2)


def check_offseason_keepalive(today, made_data_changes):
    hb = {"lastMatchSync": str(today), "lastKeepalive": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    old_hb = {}
    if os.path.exists(HEARTBEAT_JSON):
        try:
            with open(HEARTBEAT_JSON, "r", encoding="utf-8") as f:
                old_hb = json.load(f)
        except Exception:
            old_hb = {}

    if made_data_changes:
        hb["note"] = "Updated automatically with latest match/fixture sync."
        with open(HEARTBEAT_JSON, "w", encoding="utf-8") as f:
            json.dump(hb, f, indent=2)
            f.write("\n")
        return True

    last_ka = (old_hb.get("lastKeepalive") or "2026-12-22")[:10]
    try:
        last_dt = datetime.datetime.strptime(last_ka, "%Y-%m-%d").date()
        days_quiet = (today - last_dt).days
    except Exception:
        days_quiet = 40

    if days_quiet >= 35:
        hb["lastMatchSync"] = old_hb.get("lastMatchSync") or str(today)
        hb["note"] = f"Keepalive ping after {days_quiet} quiet days to keep GitHub Actions scheduled sync active."
        with open(HEARTBEAT_JSON, "w", encoding="utf-8") as f:
            json.dump(hb, f, indent=2)
            f.write("\n")
        print(f"Keepalive heartbeat refreshed after {days_quiet} quiet days.")
        return True

    print(f"No keepalive needed yet ({days_quiet}/35 quiet days).")
    return False


def main():
    core = load_js_json(DATA_JS)
    fm = load_js_json(FOTMOB_JS)
    clubs = core["clubs"]
    synced_ids = set(fm.get("syncedEventIds") or [])
    player_by_key = {(fold_ascii(p["name"]), p["club"]): p for p in fm["players"]}

    today = datetime.datetime.now(datetime.timezone.utc).date()
    past_start = today - datetime.timedelta(days=14)
    future_end = today + datetime.timedelta(days=60)
    drange = f"{past_start.strftime('%Y%m%d')}-{future_end.strftime('%Y%m%d')}"

    existing_past_map = {(m["comp"], m["home"], m["away"], m["date"][:7]): m for m in fm["pastMatches"]}
    existing_up_map = {(fx["comp"], fx["home"], fx["away"], fx["date"][:7]): fx for fx in core["fixtures"]}

    added_past = enriched_past = added_upcoming = updated_upcoming = 0
    detail_fetches_left = 12

    for comp, slug in LEAGUES:
        url = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{slug}/scoreboard?dates={drange}"
        try:
            payload = fetch_json(url)
        except Exception as exc:
            print(f"Skipping {comp}: {exc}")
            continue

        for ev in payload.get("events", []):
            ev_id = str(ev.get("id") or "")
            c = (ev.get("competitions") or [{}])[0]
            comps = c.get("competitors", [])
            h_obj = next((x for x in comps if x.get("homeAway") == "home"), None)
            a_obj = next((x for x in comps if x.get("homeAway") == "away"), None)
            if not h_obj or not a_obj:
                continue

            h_code = match_club_code(clubs, ((h_obj.get("team") or {}).get("displayName") or ""))
            a_code = match_club_code(clubs, ((a_obj.get("team") or {}).get("displayName") or ""))
            if not h_code or not a_code:
                continue

            date_ist, time_ist = to_ist_date_and_time(ev.get("date", ""), today)
            rnd = infer_round(comp, ev, date_ist)
            leg = infer_knockout_leg(comp, rnd, date_ist)
            venue = ((c.get("venue") or {}).get("fullName")) or clubs[h_code]["stadium"]
            completed = bool(((c.get("status") or {}).get("type") or {}).get("completed"))
            m_key = (comp, h_code, a_code, date_ist[:7])

            if completed:
                hs = int(h_obj.get("score", 0))
                as_ = int(a_obj.get("score", 0))
                existing_m = existing_past_map.get(m_key)

                if existing_m and not existing_m.get("syncedDetail") and ev_id and detail_fetches_left > 0:
                    try:
                        det = fetch_and_parse_summary(slug, ev_id, h_code, a_code, hs, as_, clubs)
                        detail_fetches_left -= 1
                        if det:
                            existing_m["stats"] = det["stats"]
                            existing_m["events"] = det["events"]
                            existing_m["shots"] = det["shots"]
                            existing_m["lineups"] = {"homeForm": det["homeForm"], "awayForm": det["awayForm"], "homeXI": det["homeXI"], "awayXI": det["awayXI"]}
                            existing_m["syncedDetail"] = True
                            existing_m["xgSource"] = det["xgSource"]
                            if ev_id not in synced_ids:
                                merge_players_from_match(fm["players"], h_code, comp, det["homeXI"], det["scorerGoals"], det["scorerAssists"], player_by_key)
                                merge_players_from_match(fm["players"], a_code, comp, det["awayXI"], det["scorerGoals"], det["scorerAssists"], player_by_key)
                                synced_ids.add(ev_id)
                            enriched_past += 1
                    except Exception as exc:
                        print(f"Summary backfill skipped for {ev_id}: {exc}")
                    continue

                if existing_m:
                    continue

                hc, ac = clubs[h_code], clubs[a_code]
                det = None
                if ev_id and detail_fetches_left > 0:
                    try:
                        det = fetch_and_parse_summary(slug, ev_id, h_code, a_code, hs, as_, clubs)
                        detail_fetches_left -= 1
                    except Exception as exc:
                        print(f"Summary fetch skipped for {ev_id}: {exc}")

                if det:
                    stats_obj, events_arr, shots_arr = det["stats"], det["events"], det["shots"]
                    lineups_obj = {"homeForm": det["homeForm"], "awayForm": det["awayForm"], "homeXI": det["homeXI"], "awayXI": det["awayXI"]}
                    if ev_id not in synced_ids:
                        merge_players_from_match(fm["players"], h_code, comp, det["homeXI"], det["scorerGoals"], det["scorerAssists"], player_by_key)
                        merge_players_from_match(fm["players"], a_code, comp, det["awayXI"], det["scorerGoals"], det["scorerAssists"], player_by_key)
                        synced_ids.add(ev_id)
                    all_rated = sorted(det["homeXI"] + det["awayXI"], key=lambda x: -x["r"])
                    motm_name = all_rated[0]["fullName"] if all_rated else f"{(hc if hs >= as_ else ac)['short']} Standout"
                    motm_pid = all_rated[0].get("pid") if all_rated else None
                    motm_r = all_rated[0]["r"] if all_rated else 8.0
                    motm_club = h_code if all_rated and all_rated[0] in det["homeXI"] else a_code
                else:
                    p_h = max(32, min(70, round(hc["poss"] + (50 - ac["poss"]) * 0.5 + 2)))
                    xg_h = round(max(0.35, hs * 0.65 + hc["attXG"] * 0.3), 2)
                    xg_a = round(max(0.28, as_ * 0.65 + ac["attXG"] * 0.3), 2)
                    stats_obj = {
                        "poss": [p_h, 100 - p_h], "xg": [xg_h, xg_a], "xgot": [xg_h, xg_a],
                        "shots": [max(hs + 3, 9), max(as_ + 2, 7)], "sot": [hs + 2, as_ + 1],
                        "bigChances": [max(hs, 1), max(as_, 1)], "passes": [round(p_h * 8.2), round((100 - p_h) * 8.2)],
                        "passAcc": [84, 82], "corners": [5, 4], "tackles": [18, 17], "fouls": [11, 12], "saves": [2, 2]
                    }
                    events_arr = [{"min": "90'", "team": "home" if hs >= as_ else "away", "type": "goal" if (hs + as_) > 0 else "save", "player": "Full Time", "detail": f"Auto-synced final score {hs}-{as_}"}]
                    shots_arr = []
                    lineups_obj = {"homeForm": "4-3-3", "awayForm": "4-3-3", "homeXI": [], "awayXI": []}
                    motm_name = f"{(hc if hs >= as_ else ac)['short']} Standout"
                    motm_pid = None
                    motm_r = round(min(9.2, 7.8 + abs(hs - as_) * 0.3), 1)
                    motm_club = h_code if hs >= as_ else a_code

                poss_h = stats_obj["poss"][0]
                push_h = min(84, max(44, round(50 + (poss_h - 50) * 0.7 + hs * 2.5)))
                push_a = min(84, max(44, round(50 + ((100 - poss_h) - 50) * 0.7 + as_ * 2.5)))

                new_m = {
                    "id": f"pm-{comp.lower()}-{h_code.lower()}-{a_code.lower()}-r{rnd}-{date_ist.replace('-', '')}",
                    "espnEventId": ev_id, "comp": comp, "round": rnd, "date": date_ist,
                    "venue": venue, "home": h_code, "away": a_code, "hs": hs, "as": as_,
                    "ht": f"{hs // 2} - {as_ // 2}",
                    "motm": {"name": motm_name, "playerId": motm_pid, "club": motm_club, "rating": motm_r, "summary": f"Auto-synced ({hc['short']} {hs}-{as_} {ac['short']})"},
                    "stats": stats_obj,
                    "momentum": [round((hs - as_) * 6 + math.sin(b) * 14) for b in range(18)],
                    "events": events_arr, "shots": shots_arr, "lineups": lineups_obj,
                    "syncedDetail": bool(det), "xgSource": "estimated", "heatmapSource": "tactical-zone-estimate",
                    "teamZones": {
                        "home": [{"x": push_h, "y": 48, "sx": 16, "sy": 18, "w": 1.4}, {"x": min(88, push_h + 12), "y": 30, "sx": 12, "sy": 14, "w": 1.15}],
                        "away": [{"x": push_a, "y": 52, "sx": 16, "sy": 18, "w": 1.4}, {"x": min(88, push_a + 12), "y": 70, "sx": 12, "sy": 14, "w": 1.15}]
                    }
                }
                fm["pastMatches"].insert(0, new_m)
                existing_past_map[m_key] = new_m

                prev_len = len(core["fixtures"])
                core["fixtures"] = [
                    f for f in core["fixtures"]
                    if not (f["comp"] == comp and f["home"] == h_code and f["away"] == a_code and f["date"][:7] == date_ist[:7])
                ]
                if len(core["fixtures"]) < prev_len and (comp != "UCL" or rnd <= 8):
                    for row in core["standings"].get(comp, []):
                        if row["code"] == h_code:
                            row["p"] += 1; row["gf"] += hs; row["ga"] += as_
                            if hs > as_: row["w"] += 1; row["pts"] += 3
                            elif hs < as_: row["l"] += 1
                            else: row["d"] += 1; row["pts"] += 1
                        elif row["code"] == a_code:
                            row["p"] += 1; row["gf"] += as_; row["ga"] += hs
                            if as_ > hs: row["w"] += 1; row["pts"] += 3
                            elif as_ < hs: row["l"] += 1
                            else: row["d"] += 1; row["pts"] += 1
                    core["standings"][comp].sort(key=lambda r: (-r["pts"], -(r["gf"] - r["ga"]), -r["gf"]))

                update_club_elo_and_form(clubs, comp, h_code, a_code, hs, as_, stats_obj["xg"][0], stats_obj["xg"][1])
                added_past += 1

            else:
                if m_key in existing_past_map:
                    continue
                existing_fx = existing_up_map.get(m_key)
                if existing_fx:
                    if existing_fx["date"] != date_ist or existing_fx["timeIST"] != time_ist:
                        existing_fx["date"] = date_ist
                        existing_fx["timeIST"] = time_ist
                        existing_fx["venue"] = venue
                        existing_fx["provisional"] = 0
                        updated_upcoming += 1
                    continue

                new_fx = {
                    "id": f"{comp.lower()}-auto-{h_code.lower()}-{a_code.lower()}-{date_ist.replace('-', '')}",
                    "comp": comp, "round": rnd, "date": date_ist, "timeIST": time_ist,
                    "home": h_code, "away": a_code, "venue": venue,
                    "provisional": 0,
                    "neutral": 1 if (comp == "UCL" and rnd == 13) else 0,
                    "knockout": 1 if (comp == "UCL" and rnd >= 9) else 0,
                    "leg": leg
                }
                core["fixtures"].append(new_fx)
                existing_up_map[m_key] = new_fx
                added_upcoming += 1

    made_changes = (added_past > 0 or enriched_past > 0 or added_upcoming > 0 or updated_upcoming > 0)
    if made_changes:
        core["asOf"] = str(today)
        fm["asOf"] = str(today)
        fm["syncedEventIds"] = sorted(synced_ids)
        core["fixtures"].sort(key=lambda x: (x["date"], x["timeIST"]))
        fm["pastMatches"].sort(key=lambda x: x["date"], reverse=True)
        save_js_json(DATA_JS, f"PitchIQ 2026-27 dataset (auto-updated {today})", "PITCHIQ_DATA", core)
        save_js_json(FOTMOB_JS, f"PitchIQ FotMob dataset v6 (auto-updated {today})", "PITCHIQ_FOTMOB_DATA", fm)
        print(f"Auto-update v6 done: +{added_past} completed, {enriched_past} enriched, +{added_upcoming} upcoming, {updated_upcoming} rescheduled.")
    else:
        print("Dataset already up to date (0 new matches, enrichments, or fixtures).")

    check_offseason_keepalive(today, made_changes)


if __name__ == "__main__":
    main()
