#!/usr/bin/env python3
"""Append a totals snapshot to data/history.json for the time-series chart.

Reads the three platform data files, appends one point, prunes to the last
2000 points. Owned by the GitHub Actions workflow; workers never write it.
"""
import json
import os
from datetime import datetime, timezone

DATA = "data"
MAX_POINTS = 2000


def views(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as f:
        d = json.load(f)
    return sum(v.get("views", 0) for v in d.get("videos", []))


tt = views("tiktok.json")
yt = views("youtube.json")
fb = views("facebook.json")

def field(name, key):
    try:
        with open(os.path.join(DATA, name), encoding="utf-8") as f:
            return json.load(f).get(key)
    except Exception:
        return None


now = datetime.now(timezone.utc).isoformat(timespec="seconds")
point = {"t": now, "tiktok": tt, "youtube": yt, "facebook": fb, "total": tt + yt + fb}
tf, ys = field("tiktok.json", "followers"), field("youtube.json", "subscribers")
if tf is not None:
    point["tiktok_followers"] = tf
ff = field("facebook.json", "followers")
if ff is not None:
    point["facebook_followers"] = ff
if ys is not None:
    point["youtube_subscribers"] = ys

path = os.path.join(DATA, "history.json")
if os.path.exists(path):
    with open(path, encoding="utf-8") as f:
        h = json.load(f)
else:
    h = {"points": []}

# skip if the last point is under 4 minutes old (manual re-runs)
if h["points"]:
    last = datetime.fromisoformat(h["points"][-1]["t"].replace("Z", "+00:00"))
    if (datetime.now(timezone.utc) - last).total_seconds() < 240:
        print("skip: last point too recent")
        raise SystemExit(0)

h["points"].append(point)
h["points"] = h["points"][-MAX_POINTS:]
with open(path, "w", encoding="utf-8") as f:
    json.dump(h, f, ensure_ascii=False, indent=1)
    f.write("\n")
print("history points:", len(h["points"]))
