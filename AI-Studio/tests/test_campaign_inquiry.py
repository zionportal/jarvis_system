"""Exercise the campaign conversation through both AVA inputs. All providers are fixtures."""
from pathlib import Path

base = Path(__file__).with_name("test_campaign_ui.py")
g = {"__file__": str(base)}
exec(compile(base.read_text(encoding="utf-8").split("\nwith sync_playwright() as pw:", 1)[0], str(base), "exec"), g)
f, expect = g["f"], g["expect"]
terms = ["coastal trail near me", "coastal trail map", "coastal trail guide", "beach hikes", "city bus route"]
data = g["campaign"]["data"]
data["keywords"] = [dict(term=t, ranks=[], angles=[dict(question="How do I get there?",note="",assets={})]) for t in terms]
site, url = "https://example.org/", "https://example.org/trail/"
report = dict(source="serpclean", market="River City,Georgia,United States", day="2025-01-02", device="desktop",
              update={"state":"current","due":"2099-01-02"}, site=site, rows=[])
for term, position in zip(terms, [5,1,3,4,2]):
    places = ["guide.org", "trail.org", "lighthouse.org", "river.org"]
    places.insert(position-1, "example.org")
    report["rows"].append(dict(term=term,position=position,top=places,history=[],title="Guide",depth=20))
report["rows"][0]["crossCheck"]=dict(source="serpapi",day="2025-01-02",position=None,depth=8,
                                     top=["river.org","trail.org","art.org","city.org","forest.org"])
info = dict(site=site,checkedAt="2025-01-01",status="access-required",
            matches=[dict(term=t,url=url if i<4 else site) for i,t in enumerate(terms)])
reviews = [dict(day="2025-01-02",terms=terms[:4],ownUrl=url,otherUrl="https://guide.org/guide/",
                otherName="Blue Ocean", shared="Both have directions.", difference="Blue Ocean provides a route map.",
                next="Would a short route map help visitors?"),
           dict(day="2025-01-02",terms=terms[:4],ownUrl=url,otherUrl="https://trail.org/coast/",
                otherName="Smith & Smith",shared="Both pages discuss safety.",difference="A separate FAQ for tides. <iframe>",
                next="Would a tide chart be useful?")]
video_id="abcdefghijk"
link="https://www.youtube.com/watch?v="+video_id
video_calls,checks,errors=[],[],[]
offline=False
prompt="Okay, Ava, let's go down that coastal trail rabbit hole. Find out where Blue is actually ranking, who's beating him and what they're doing that we're not."


def writes():
    return [r for r in g["campaign_calls"] if r["action"]=="campaign-save"]


def handle(route):
    req=route.request
    if req.url.split("?")[0]==f["site"]+"api/workspace":
        body=req.post_data_json
        if body.get("action")=="campaign-baseline":
            checks.append(body)
            if offline:
                return route.fulfill(status=503,json={"error":"Jupiter offline"})
            return route.fulfill(json={"info":info,"baseline":None,"organic":report,"reviews":reviews})
        if body.get("action")=="campaign-videos":
            assert body==dict(action="campaign-videos",folderId="demo",id="campaign-fixture",
                              revision=g["campaign"]["revision"],ids=[video_id],**({} if video_calls else {"preview":True})),body.keys()
            video_calls.append(body)
            return route.fulfill(json={"videos":[dict(id=video_id,title="Public example",views=843,responses=0)]})
    return g["handle"](route)


with g["sync_playwright"]() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={"width":1536,"height":694},reduced_motion="reduce")
    page.set_default_timeout(8000)
    q=page.locator
    f["page"],f["q"]=page,q
    page.route("**/*",handle)
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""(() => {
      window.answers=[];
      window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
      Object.defineProperty(window,'speechSynthesis',{value:{
        getVoices:()=>[{lang:'en-US',name:'Remote',localService:false},{lang:'en-US',name:'Local',localService:true}],
        speak:m=>{window.answers.push([m.text,m.voice.localService]);m.onend?.()}, cancel:()=>{}
      },configurable:true});
    })();""")
    ask,say=f["navigate"],f["speak"]
    page.goto(f["site"],wait_until="networkidle")
    q('[data-page="cabinet"]').click()
    expect(q("#desktop-voice")).to_have_attribute("title","Speak to Ava · Up to 6 seconds on Jupiter")
    q('.cb-desk .cb-file').click()
    expect(q('.rankBlock b')).to_have_text("#5")
    ask("Explode")
    expect(q("#desktop-voice")).to_have_attribute("title","Speak to Ava · Up to 24 seconds on Jupiter")
    expect(q("#desktop-clip small")).to_contain_text("24 seconds")
    expect(q("#desktop-ask-form label span")).to_have_text("Campaign research")
    ask(prompt)
    brief=q(".cp-inquiry[open]")
    answer=q(".iq-answer")
    expect(brief.locator("h2")).to_have_text("Coastal trail")
    expect(q(".iq-key")).to_have_count(4)
    expect(q(".iq-key").last).to_contain_text("Same target page")
    expect(answer).to_contain_text("SerpApi")
    expect(answer).to_contain_text("first 8 results")
    expect(answer).to_contain_text("Blue Ocean and Smith & Smith")
    expect(answer).to_contain_text("3 of 4")
    expect(answer).to_contain_text("route map")
    expect(answer).to_contain_text("keyword 4")
    assert not page.evaluate("window.answers")
    original=answer.inner_text()
    for width,height in [(1536,694),(1366,768),(1280,503),(985,530),(900,603),(768,515),(390,844),(320,650),(640,330)]:
        page.set_viewport_size(dict(width=width,height=height))
        for node in [brief,q(".iq-body"),q(".iq-list"),q(".iq-answer"),q(".iq-controls")]:
            assert node.evaluate("e=>e.scrollWidth<=e.clientWidth+1"),(width,height,str(node))
        assert brief.evaluate("""el=>el.getBoundingClientRect().bottom<=
            document.getElementById('desktop-voice').getBoundingClientRect().top+3"""),(width,height)
        assert q(".iq-key").evaluate_all("""rows=>rows.every((r,i)=>{
            const b=r.getBoundingClientRect();
            return b.height>=30 && (!i||rows[i-1].getBoundingClientRect().bottom<=b.top);
        })""")
    page.set_viewport_size(dict(width=1366,height=768))
    ask("Close investigation")
    say(prompt)
    expect(answer).to_have_text(original,use_inner_text=True)
    page.wait_for_function("window.answers.length===1")
    spoken=page.evaluate("window.answers[0]")
    assert spoken[1] and "SerpApi" in spoken[0] and "route map" in spoken[0] and "beach hikes" in spoken[0]
    assert "River City" in spoken[0] and "desktop" in spoken[0] and "SerpClean" in spoken[0]
    ask("Where do we have room to improve?")
    expect(answer).to_contain_text("route map")
    ask("Who is beating him?")
    expect(q(".iq-rival").first).to_contain_text("Blue Ocean")
    say("Okay, Ava, compare competitor two")
    expect(answer).to_contain_text("separate FAQ")
    page.wait_for_function("window.answers.length>=2")
    assert all(x in page.evaluate("window.answers.at(-1)[0]") for x in ("River City", "SerpClean", "disputed"))
    ask("What are they doing that we're not?")
    expect(answer).to_contain_text("Smith & Smith")
    expect(answer).not_to_contain_text("route map")
    assert not q(".iq-answer iframe").count()
    assert q(".iq-review a").last.get_attribute("rel")=="noopener noreferrer"
    ask("Ava, what should we do next?")
    expect(answer).to_contain_text("tide chart")
    expect(answer).to_contain_text("beach hikes")
    ask("Draft an angle")
    expect(q("[name=angle]")).to_have_value("Would a tide chart be useful?")
    expect(q("[name=note]")).to_have_value("A separate FAQ for tides. <iframe>\n"+url+"\nhttps://trail.org/coast/\nReviewed 2025-01-02")
    ask("Cancel")
    expect(answer).to_contain_text("tide chart")
    ask("Okay, Ava, what is Blue Ocean doing differently?")
    expect(answer).to_contain_text("route map")
    expect(answer).not_to_contain_text("separate FAQ")
    say("OK. Ava. Show your sources.")
    expect(answer).to_contain_text("Property access required")
    expect(answer).to_contain_text("forest.org")
    ask("What changed?")
    expect(answer).to_contain_text("two comparable readings")
    ask("Show keyword one")
    expect(q(".iq-key").first).to_have_attribute("aria-pressed","true")
    ask("Go back")
    expect(q(".iq-key[aria-pressed=true]")).to_have_count(0)
    ask("What does his video metrics look like?")
    expect(answer).to_contain_text("No video measurements")
    assert not writes() and not video_calls and len(checks)==1
    say("Link a video")
    expect(q(".iq-measure")).to_be_visible()
    ask("Set title to Field guide")
    ask("Set link to "+link)
    ask("Check YouTube")
    expect(q(".iq-origin")).to_contain_text("843 views")
    expect(q("[name=views]")).to_have_value("")
    expect(q("[name=title]")).to_have_value("Field guide")
    ask("Cancel")
    assert not writes() and len(video_calls)==1
    ask("Link a video")
    ask("Set title to Field guide")
    ask("Set link to "+link)
    ask("Save link")
    expect(q(".iq-post .iq-test")).to_contain_text("843 views")
    expect(q(".iq-key[aria-pressed=true]")).to_have_count(0)
    assert len(writes())==1 and len(video_calls)==1
    saved=writes()[0]["data"]["tracking"][0]
    assert saved["points"]==[] and saved["term"]=="beach hikes" and saved["title"]=="Field guide"
    assert "Public example" not in str(writes())
    ask("How is Pinterest doing?")
    expect(answer).to_contain_text("No Pinterest measurements")
    ask("Link a post")
    ask("Set link to https://www.pinterest.com/pin/123/")
    ask("Set title to Trail map")
    ask("Set views to 1,250")
    ask("Set responses to zero")
    ask("Set date to January 3, 2025")
    expect(q("[name=views]")).to_have_value("1250")
    say("Save reading")
    expect(answer).to_contain_text("1,250")
    ask("Update item one")
    ask("Set views to 1500")
    ask("Set responses to 4")
    ask("Set date to January 3, 2025")
    ask("Save changes")
    expect(q(".cp-warning")).to_contain_text("already has a reading")
    assert len(writes())==2
    ask("Set date to January 8, 2025")
    ask("Save changes")
    expect(answer).to_contain_text("4 more responses")
    expect(q(".iq-metrics")).to_contain_text("+250")
    assert len(writes())==3
    ask("Show all channels")
    expect(q(".iq-post")).to_have_count(2)
    assert len(video_calls)==1
    ask("Check YouTube metrics")
    expect(q(".iq-post .iq-test")).to_contain_text("843 views")
    assert len(video_calls)==2
    ask("What about city bus route?")
    expect(q(".iq-key")).to_have_count(1)
    ask("Show video metrics")
    expect(q(".iq-post")).to_have_count(0)
    assert len(video_calls)==2
    ask("Investigate a subject with no match")
    expect(answer).to_contain_text("No tracked keyword")
    ask(prompt)
    ask("What should we do next?")
    ask("Draft an angle")
    ask("Save changes and publish")
    expect(q("[name=angle]")).to_be_visible()
    assert len(writes())==3
    ask("Save changes")
    expect(q(".cp-inquiry")).to_be_visible()
    assert len(writes())==4 and len(writes()[-1]["data"]["tracking"])==2
    ask("Work on this keyword")
    expect(q(".cp-board .key.sel")).to_contain_text("beach hikes")
    ask("Show rankings")
    q("[data-act=investigate]").last.click()
    expect(q(".iq-answer")).to_contain_text("beach hikes")
    ask("Cancel")
    expect(q(".kr-name")).to_have_text("beach hikes")
    ask("Cancel")
    ask(prompt)
    ask("Work on keyword five")
    expect(q(".cp-warning")).to_contain_text("in this topic")
    ask("Work on keyword two")
    expect(q(".cp-board .key.sel")).to_contain_text("coastal trail map")
    ask(prompt)
    offline=True
    ask("Refresh rankings")
    expect(answer).to_contain_text("Jupiter is unavailable")
    expect(q(".iq-key")).to_have_count(4)
    ask("Close investigation")
    q(".cp-bookmark").click()
    expect(q("#desktop-voice")).to_have_attribute("title","Speak to Ava · Up to 6 seconds on Jupiter")
    expect(q("#desktop-clip small")).to_contain_text("6 seconds")
    assert len(writes())==4 and not f["writes"]
    assert not g["network_attempts"] and not errors and not f["other"],(errors,f["other"])
    browser.close()
print("PASS campaign inquiry, local voice, cross-project isolation, evidence, responsive layout, public video checks and deliberate saves")
