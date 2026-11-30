import json,datetime,re
tz=datetime.timezone(datetime.timedelta(hours=2))
src=open('/downloads/views-dash/src/data.ts',encoding='utf8').read()
now=datetime.datetime(2026,11,30,8,29,tzinfo=tz).isoformat()
tt_ids=["7713670171881213205","7713588757026426132","7713301713226124551","7712943545031724306","7712848777631108404","7712785691414908180","7712569735510002964","7712372632691264775","7712010965247692033","7711416115255151893","7711409958771772679"]
def block(pid):
    m=re.search(r"id: '%s'.*?videos: \[(.*?)\] \}"%pid,src,re.S).group(1)
    return re.findall(r"title: '(.*?)', views: (\d+)(?:, likes: (\d+))?",m.replace('\\"','"'))
tt=[]
for (t,v,_),vid in zip(block('tiktok'),tt_ids):
    ts=datetime.datetime.fromtimestamp(int(vid)>>32,tz).isoformat()
    tt.append({"id":vid,"title":t,"views":int(v),"published":ts,"url":f"https://www.tiktok.com/@khareg.elnamat/video/{vid}"})
json.dump({"updated":now,"followers":60,"likes":288,"videos":tt},open('data/tiktok.json','w'),ensure_ascii=False,indent=1)
fbt=["2026-11-30T08:07","2026-11-30T08:00","2026-11-30T05:00","2026-11-29T22:22","2026-11-29T19:59","2026-11-29T12:31","2026-11-27T12:43","2026-11-26T19:20","2026-11-26T09:03","2026-11-25T22:58","2026-11-25T13:55","2026-11-25T07:03","2026-11-24T23:39"]
fb=[]
for (t,v,l),p in zip(block('facebook'),fbt):
    fb.append({"title":t,"views":int(v),"likes":int(l or 0),"published":p+":00+02:00"})
json.dump({"updated":now,"videos":fb},open('data/facebook.json','w'),ensure_ascii=False,indent=1)
yt=[("8aX37Z6UWNY","سؤال بريء من طفل (Short)","2026-11-30T05:27:38+00:00",1,1),("MOILvD5d8ZE","الوريثة - الجزء 3 من 5","2026-11-29T07:00:31+00:00",399,13),("-hV1h1bWooA","الوريثة - الجزء 2 من 5","2026-11-28T07:00:11+00:00",1260,22),("i-ktuXb9gKE","الوريثة - الجزء 1 من 5","2026-11-27T11:58:04+00:00",1473,22)]
json.dump({"updated":now,"videos":[{"id":i,"title":t,"published":p,"views":v,"likes":l,"url":"https://www.youtube.com/watch?v="+i} for i,t,p,v,l in yt]},open('data/youtube.json','w'),ensure_ascii=False,indent=1)
print(len(tt),len(fb),len(yt))
