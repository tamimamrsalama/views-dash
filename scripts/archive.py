#!/usr/bin/env python3
"""Append-only archive. Nothing here is ever trimmed or deleted. Workflow-owned.

data/archive/videos.json      registry: every video ever seen, per platform, with a per-day rollup
data/archive/days.json        per-day account totals (followers, views, likes) per platform
data/archive/points-YYYY-MM.json   every account-level point from history.json (deduped by t)
data/archive/vpts-YYYY-MM.json     every per-video reading: key -> [[epoch, views, likes, comments, shares, saves], ...]
"""
import json, os, time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

DATA = "data"
ARC = os.path.join(DATA, "archive")
CAIRO = ZoneInfo("Africa/Cairo")
os.makedirs(ARC, exist_ok=True)


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


def day_of(epoch):
    return datetime.fromtimestamp(epoch, CAIRO).strftime("%Y-%m-%d")


def month_of(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m")


# ---- account-level points: copy every history point into monthly shards ----
hist = load(os.path.join(DATA, "history.json"), {"points": []})
by_month = {}
for p in hist.get("points", []):
    try:
        ep = int(datetime.fromisoformat(p["t"].replace("Z", "+00:00")).timestamp())
    except Exception:
        continue
    by_month.setdefault(month_of(ep), []).append(p)
for m, pts in by_month.items():
    path = os.path.join(ARC, "points-%s.json" % m)
    cur = load(path, {"points": []})
    seen = {q["t"] for q in cur["points"]}
    add = [p for p in pts if p["t"] not in seen]
    if add:
        cur["points"] = sorted(cur["points"] + add, key=lambda q: q["t"])
        save(path, cur)

# ---- per-day account totals ----
days = load(os.path.join(ARC, "days.json"), {"days": {}})
for p in hist.get("points", []):
    try:
        ep = int(datetime.fromisoformat(p["t"].replace("Z", "+00:00")).timestamp())
    except Exception:
        continue
    d = days["days"].setdefault(day_of(ep), {})
    for k, v in p.items():
        if k != "t":
            d[k] = v  # last reading of the day wins; points are in time order
    d["_last"] = max(d.get("_last", 0), ep)
save(os.path.join(ARC, "days.json"), days)

# ---- per-video registry + raw readings ----
reg = load(os.path.join(ARC, "videos.json"), {"videos": {}})
V = reg["videos"]
now = int(time.time())
FIELDS = ["views", "likes", "comments", "shares", "saves"]
index = {}
for k, e in V.items():
    index[(e["platform"], e.get("published", ""), e.get("title", ""))] = k


def ensure(plat, v):
    pid = str(v.get("id") or "")
    if not pid and v.get("url"):
        pid = v["url"].rstrip("/").split("/")[-1].split("?")[0]
    title = v.get("title", "")
    pub = v.get("published", "")
    k = index.get((plat, pub, title))
    if k is None:
        k = plat + ":" + (pid or (pub + "|" + title))
        if k in V and (plat, pub, title) not in index:
            pass
    e = V.setdefault(k, {"platform": plat, "id": pid, "title": title, "published": pub, "first_seen": now, "days": {}})
    index[(plat, pub, title)] = k
    e["title"] = title or e.get("title", "")
    if pub:
        e["published"] = pub
    if v.get("url"):
        e["url"] = v["url"]
    if pid and not e.get("id"):
        e["id"] = pid
    e["last_seen"] = now
    return k, e


month = month_of(now)
vpath = os.path.join(ARC, "vpts-%s.json" % month)
vp = load(vpath, {"pts": {}})
for plat in ("tiktok", "youtube", "facebook"):
    for v in load(os.path.join(DATA, plat + ".json"), {"videos": []}).get("videos", []):
        k, e = ensure(plat, v)
        row = [v.get(f) for f in FIELDS]
        if row[1] is None and v.get("reactions") is not None:
            row[1] = v.get("reactions")
        lst = vp["pts"].setdefault(k, [])
        if not lst or lst[-1][1:] != row:
            lst.append([now] + row)
        dd = day_of(now)
        cell = e["days"].setdefault(dd, {})
        for f, val in zip(["v", "l", "c", "s", "sv"], row):
            if val is not None:
                cell[f] = val
        for extra, short in (("viewers", "vw"), ("views_3s", "v3"), ("avg_watch_sec", "aw"), ("reach", "rc"), ("views_1m", "v1m")):
            if v.get(extra) is not None:
                cell[short] = v[extra]
        e["last"] = {f: x for f, x in zip(FIELDS, row) if x is not None}
# bootstrap: copy older videos_history readings once, mapped onto registry keys (deduped by epoch)
vh = load(os.path.join(DATA, "videos_history.json"), {"videos": {}})
for key, e in vh.get("videos", {}).items():
    plat, rest = key.split(":", 1)
    rk = None
    for k2, e2 in V.items():
        if e2["platform"] == plat and (e2.get("id") == rest or e2.get("title") == e.get("title")):
            rk = k2
            break
    if rk is None:
        continue
    for ep, views in e.get("pts", []):
        mp = os.path.join(ARC, "vpts-%s.json" % month_of(ep))
        d = vp if mp == vpath else load(mp, {"pts": {}})
        lst = d["pts"].setdefault(rk, [])
        if not any(r[0] == ep for r in lst):
            lst.append([ep, views, None, None, None, None])
            lst.sort(key=lambda r: r[0])
        if mp != vpath:
            save(mp, d)
save(vpath, vp)
save(os.path.join(ARC, "videos.json"), reg)
print("archived videos:", len(V))


# ---- weekly summary snapshot, written once on each Sunday (Cairo) and never changed ----
def weekly():
    nowc = datetime.now(CAIRO)
    if nowc.weekday() != 6 and not os.environ.get("FORCE_WEEKLY"):
        return
    key = nowc.strftime("%Y-%m-%d")
    path = os.path.join(ARC, "weekly.json")
    w = load(path, {"weeks": {}})
    if key in w["weeks"]:
        return
    pts = hist.get("points", [])
    cut = time.time() - 7 * 86400
    win = [p for p in pts if datetime.fromisoformat(p["t"].replace("Z", "+00:00")).timestamp() >= cut]
    gained = {}
    if len(win) >= 2:
        for pl in ("tiktok", "youtube", "facebook"):
            if win[0].get(pl) is not None and win[-1].get(pl) is not None:
                gained[pl] = win[-1][pl] - win[0][pl]
    fol = {}
    for k in ("tiktok_followers", "youtube_subscribers", "facebook_followers"):
        ser = [p[k] for p in win if p.get(k) is not None]
        if len(ser) >= 2:
            fol[k] = ser[-1] - ser[0]
    posts = []
    for k, e in V.items():
        try:
            pub = datetime.fromisoformat(e.get("published", "")).timestamp()
        except Exception:
            continue
        if pub >= cut and pub <= time.time() + 86400:
            posts.append({"platform": e["platform"], "title": e.get("title", ""), "views": (e.get("last") or {}).get("views", 0)})
    posts.sort(key=lambda p: -p["views"])
    w["weeks"][key] = {"from": datetime.fromtimestamp(cut, CAIRO).strftime("%Y-%m-%d"), "views_gained": gained, "followers_gained": fol, "top_posts": posts[:5], "weakest": posts[-3:] if len(posts) > 5 else [], "posts": len(posts), "first_reading": win[0]["t"] if win else None}
    save(path, w)


weekly()
