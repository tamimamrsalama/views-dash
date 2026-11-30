#!/usr/bin/env python3
"""Fetch per-video view counts for the channel via YouTube Data API v3.

Needs env YT_API_KEY. Writes data/youtube.json in the shape the app reads.
Quota per run: channels.list (1) + playlistItems.list (1) + videos.list (1) = 3 units.
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API = "https://www.googleapis.com/youtube/v3"
CHANNEL_ID = "UCE0XbqQF_RzNzrjbqq8uchg"


def get(path, params):
    params["key"] = KEY
    url = API + path + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)


KEY = os.environ.get("YT_API_KEY", "").strip()
if not KEY:
    sys.exit("YT_API_KEY not set")

ch = get("/channels", {"part": "contentDetails,statistics", "id": CHANNEL_ID})
uploads = ch["items"][0]["contentDetails"]["relatedPlaylists"]["uploads"]
subscribers = int(ch["items"][0].get("statistics", {}).get("subscriberCount", 0))

items = []
token = None
while True:
    params = {"part": "snippet", "playlistId": uploads, "maxResults": 50}
    if token:
        params["pageToken"] = token
    page = get("/playlistItems", params)
    items.extend(page.get("items", []))
    token = page.get("nextPageToken")
    if not token or len(items) >= 50:  # latest 50 videos is plenty for the dashboard
        break

ids = [it["snippet"]["resourceId"]["videoId"] for it in items]
stats = {}
for i in range(0, len(ids), 50):
    vs = get("/videos", {"part": "statistics", "id": ",".join(ids[i:i + 50])})
    for v in vs.get("items", []):
        stats[v["id"]] = v.get("statistics", {})

videos = []
for it in items:
    sn = it["snippet"]
    vid = sn["resourceId"]["videoId"]
    st = stats.get(vid, {})
    videos.append({
        "id": vid,
        "title": sn.get("title", ""),
        "published": sn.get("publishedAt", ""),
        "views": int(st.get("viewCount", 0)),
        "likes": int(st.get("likeCount", 0)),
        "url": "https://www.youtube.com/watch?v=" + vid,
    })

out = {
    "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    "subscribers": subscribers,
    "videos": videos,
}
os.makedirs("data", exist_ok=True)
with open("data/youtube.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write("\n")
print("wrote data/youtube.json with", len(videos), "videos")
