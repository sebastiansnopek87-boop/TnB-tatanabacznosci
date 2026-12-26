// Read-only acceptance check for the restoration branch. Never print signed URLs.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = new URL(process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173");
assert.ok(["localhost","127.0.0.1"].includes(base.hostname));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(15000);
  const responses=[];
  page.on("response",response=>{
    const path=new URL(response.url()).pathname;
    if(path.endsWith("/tnb-podcast") || path.endsWith("/tnb-assets") || path.includes("/object/sign/podcast-files/")) {
      const kind=path.includes("/object/sign/")?"audio":path.split("/").pop();
      responses.push([kind,response.status()]);
    }
  });
  // Only test-shell configuration is local. Podcast API, media and covers use real public reads.
  await page.route("**/*",route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.origin===base.origin) return route.continue();
    if(url.hostname.endsWith(".supabase.co") && url.protocol==="https:"){
      if(["GET","HEAD","OPTIONS"].includes(req.method()) && (url.pathname.endsWith("/tnb-assets") || url.pathname.includes("/object/sign/podcast-files/") || url.pathname.endsWith("/tnb-podcast"))) return route.continue();
      if(req.method()==="POST" && url.pathname.endsWith("/tnb-podcast") && ["getEpisode","listEpisodes","getEpisodeMedia"].includes(req.postDataJSON()?.action)) return route.continue();
    }
    const settings={platform_name:"Tata Na Baczności",maintenance_enabled:false,notice_enabled:false,maintenance_message:"",module_visibility:{},podcast_layout:"list",brand_settings:{},visual_effects:{enabled:false},footer_show_contact:false};
    const value=url.pathname.endsWith("/platform_settings")?settings:url.pathname.endsWith("/tnb-voice")?{connected:false,items:[],username:null,profileUrl:null}:[];
    return route.fulfill({status:req.method()==="OPTIONS"?204:200,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"*","content-type":"application/json"},body:req.method()==="OPTIONS"?"":JSON.stringify(value)});
  });
  let stage="catalogue";
  try {
    await page.goto(new URL("/podcast",base).href);
    const bar=page.getByRole("complementary",{name:"Globalny odtwarzacz Głos TnB"});
    for(const [index,seconds] of [1470,1610,1659].entries()){
      const number=index+1;
      stage="episode "+number+" cover";
      const card=page.locator("#odcinki article").filter({hasText:"Odcinek "+number}).first();
      await card.scrollIntoViewIfNeeded();
      const img=card.locator('img:not([aria-hidden="true"])');
      await page.waitForFunction(el=>el.complete && el.naturalWidth>0,await img.elementHandle());
      assert.equal(await img.evaluate(el=>el.naturalWidth===1000 && el.naturalHeight===1000 && el.src.includes("/tnb-assets")),true);
      stage="episode "+number+" play";
      await card.getByRole("button",{name:"Odtwórz",exact:true}).click();
      await page.waitForFunction(()=>{const a=document.querySelector("audio");return a&&!a.paused&&a.currentTime>0&&Number.isFinite(a.duration)});
      const duration=await page.locator("audio").evaluate(a=>a.duration);
      assert.ok(Math.abs(duration-seconds)<2);
      stage="episode "+number+" seek";
      await bar.getByRole("button",{name:"Rozwiń odtwarzacz"}).click();
      await bar.getByRole("button",{name:"Przewiń 30 sekund"}).click();
      await page.waitForFunction(()=>{const a=document.querySelector("audio");return a&&!a.paused&&!a.seeking&&a.currentTime>30.5});
      if(number===3){
        stage="real audio across routes";
        await page.evaluate(()=>{window.__playing=document.querySelector("audio");window.__before=window.__playing.currentTime});
        await bar.getByRole("button",{name:"Schowaj odtwarzacz"}).click();
        await page.getByRole("button",{name:"Menu",exact:true}).click();
        await page.getByRole("dialog").getByRole("link",{name:"Biblioteka",exact:true}).click();
        await page.getByRole("heading",{name:"Biblioteka TNB",exact:true}).waitFor();
        await page.waitForFunction(()=>document.querySelector("audio")===window.__playing&&!window.__playing.paused&&window.__playing.currentTime>window.__before+0.5);
        await bar.getByRole("button",{name:"Pokaż odtwarzacz"}).click();
      }
      await bar.getByRole("button",{name:"Zakończ odtwarzanie"}).click();
      await bar.waitFor({state:"detached"});
      console.log("OK original episode",number,"duration",duration,"cover, play, seek, stop",number===3?"and SPA continuity":"");
    }
  } catch {
    console.error("Public podcast check failed at",stage,"HTTP status by type",JSON.stringify(responses.slice(-18)));
    throw new Error("Check restored public media: "+stage);
  }
} finally { await browser.close(); }
