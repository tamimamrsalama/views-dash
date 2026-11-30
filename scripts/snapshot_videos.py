#!/usr/bin/env python3
"""Per-video views over time -> data/videos_history.json (workflow-owned).

Format: {"videos": {"<platform>:<id or title>": {"title","published","pts":[[epoch_sec,views],...]}}}
A point is appended only when the video's views changed (or on first sight).
"""
import json, os, time

DATA = "data"
MAX_PTS = 800


def load(name):
    try:
        with open(os.path.join(DATA, name), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {"videos": []}


path = os.path.join(DATA, "videos_history.json")
try:
    with open(path, encoding="utf-8") as f:
        h = json.load(f)
except Exception:
    h = {"videos": {}}
h.setdefault("videos", {})

now = int(time.time())
for plat in ("tiktok", "youtube", "facebook"):
    for v in load(plat + ".json").get("videos", []):
        key = plat + ":" + str(v.get("id") or v.get("title"))
        views = int(v.get("views", 0) or 0)
        e = h["videos"].setdefault(key, {"title": v.get("title", ""), "published": v.get("published", ""), "pts": []})
        e["title"] = v.get("title", e["title"])
        e["published"] = v.get("published", e["published"])
        if not e["pts"] or e["pts"][-1][1] != views:
            e["pts"].append([now, views])
            e["pts"] = e["pts"][-MAX_PTS:]

with open(path, "w", encoding="utf-8") as f:
    json.dump(h, f, ensure_ascii=False, separators=(",", ":"))
    f.write("\n")
print("videos tracked:", len(h["videos"]))
