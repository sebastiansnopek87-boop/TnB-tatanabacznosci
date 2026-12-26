// Isolated browser regression: synthetic silent PCM and intercepted, read-only
// catalogue/settings replies. The test never writes to the actual Supabase project.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const signed = "https://audio.example.test/storage/v1/object/sign/podcast-files/test/audio.wav?token=mock";
const e = {
  id: "00000000-0000-4000-8000-000000000001", slug: "testowy-odcinek",
  title: "Testowy odcinek audio", subtitle: "", episode_number: 1, summary: "Dane testowe", description: "",
  category: "rozmowy", access: "public", has_audio: true, has_cover: false, has_external: false,
  duration_seconds: 45, featured: true, sort_order: 1, published_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
};
// A WAV containing silence, generated in-memory for a real HTMLAudioElement.
const rate = 8000, samples = 45 * rate, wav = Buffer.alloc(44 + samples * 2);
wav.write("RIFF",0); wav.writeUInt32LE(wav.length-8,4); wav.write("WAVEfmt ",8);
wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28); wav.writeUInt16LE(2,32);
wav.writeUInt16LE(16,34); wav.write("data",36); wav.writeUInt32LE(samples*2,40);
const settings = { platform_name:"Tata Na Baczności", maintenance_enabled:false, notice_enabled:false,
  maintenance_message:"", module_visibility:{}, podcast_layout:"list", brand_settings:{}, visual_effects:{enabled:false}, footer_show_contact:false };
const cors = { "access-control-allow-origin":"*", "access-control-allow-methods":"GET,POST,OPTIONS", "access-control-allow-headers":"*" };
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
  const external = [];
  page.on("request", r => {if (/fonts\.googleapis|youtube-nocookie|ytimg|cdninstagram/.test(r.url())) external.push(r.url());});
  let withChannels = false;
  await page.route("**/*", async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (req.method() === "OPTIONS") return route.fulfill({ status:204, headers:cors });
    if (req.url() === signed) {
      const match = req.headers().range?.match(/^bytes=(\d+)-(\d*)$/);
      if (match) {
        const first=Number(match[1]), last=match[2] ? Math.min(Number(match[2]),wav.length-1) : wav.length-1;
        return route.fulfill({status:206,headers:{...cors,"content-type":"audio/wav","accept-ranges":"bytes","content-range":`bytes ${first}-${last}/${wav.length}`},body:wav.subarray(first,last+1)});
      }
      return route.fulfill({status:200,headers:{...cors,"content-type":"audio/wav","accept-ranges":"bytes"},body:wav});
    }
    const action = req.method()==="POST" ? (req.postDataJSON()?.action ?? "") : "";
    let value = [];
    if (url.pathname.endsWith("/platform_settings")) value = settings;
    else if (url.pathname.endsWith("/tnb-podcast")) value = action==="listEpisodes" ? (withChannels ? [e,{...e,category:"muzyka",id:"00000000-0000-4000-8000-000000000002",title:"Test muzyki",slug:"test-muzyki"}] : [e]) : action==="getEpisode" ? e : {allowed:true,src:signed,external:null};
    else if (url.pathname.endsWith("/tnb-voice") && action==="listInstagram") value={connected:false,username:null,profileUrl:null,items:[]};
    else if (url.pathname.endsWith("/tnb-youtube") && action==="listVideos" && withChannels) value=[
      {id:"1",source:"youtube",youtube_id:"abcdefghijk",title:"Test kanału",description:""},
      {id:"2",source:"manual",external_url:"https://example.test/video",title:"Test wideo",description:""}
    ];
    else if (url.pathname.endsWith("/tnb-youtube") && action==="getPublicChannel") value={url:null,title:null};
    return route.fulfill({status:200,headers:{...cors,"content-type":"application/json"},body:JSON.stringify(value)});
  });
  await page.goto(new URL("/podcast",base).href);
  const banner = page.getByRole("region",{name:/Cookies i Twoja/});
  const settingsDialog = page.getByRole("dialog",{name:"Ustawienia cookies"});
  for(const [width,height] of [[320,568],[768,1024],[1440,900],[390,844]]){
    await page.setViewportSize({width,height});
    await banner.getByText("Dostosuj wybór").click();
    for(const box of [banner,settingsDialog]) assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().bottom<=innerHeight+1));
    assert.equal(await settingsDialog.locator("input:checked").count(),0);
    await settingsDialog.getByRole("button",{name:"Zamknij bez zmian"}).click();
  }
  await banner.getByText("Tylko niezbędne").click();
  await page.reload();
  await page.locator("footer").first().waitFor();
  assert.equal(await banner.count(),0);
  assert.deepEqual(external,[]);
  console.log("OK: cookie banner and preferences 320/390/768/1440, refusal persists");
  await page.locator("footer").getByText("Ustawienia cookies",{exact:true}).first().click();
  await settingsDialog.getByRole("checkbox",{name:/Wznawianie podcastów/}).check();
  await settingsDialog.getByText("Zapisz wybór").click();
  const nav = page.getByRole("navigation",{name:"Wybierz rodzaj materiału"});
  await nav.getByRole("button",{name:"Podcasty",exact:true}).waitFor();
  assert.equal(await nav.getByRole("button",{name:"Muzyka"}).count(),0);
  assert.equal(await page.locator("iframe").count(),0);
  await page.getByRole("button",{name:/Dodaj do ulubionych/}).click();
  await page.reload();
  await page.getByRole("button",{name:"Ulubione",exact:true}).click();
  await page.getByRole("button",{name:/Usuń z ulubionych/}).click();
  await page.getByText("Naciśnij serce przy odcinku, żeby zapisać go tutaj.").waitFor();
  await page.locator("#odcinki").getByRole("button",{name:"Wszystkie",exact:true}).click();
  await page.getByRole("button",{name:"Odtwórz",exact:true}).first().click();
  const bar=page.getByRole("complementary",{name:"Globalny odtwarzacz Głos TnB"});
  await bar.waitFor();
  // Browsers may require a second, explicit gesture after async authorization.
  const resume=bar.getByRole("button",{name:"Odtwórz",exact:true});
  await page.waitForFunction(()=>{const a=document.querySelector("audio");const button=document.querySelector('aside[aria-label="Globalny odtwarzacz Głos TnB"] button[aria-label="Odtwórz"]');return (a&&!a.paused)||(button&&!button.disabled);});
  if (await resume.isVisible() && await resume.isEnabled()) await resume.click();
  await page.waitForFunction(()=>{const a=document.querySelector("audio");return a&&!a.paused&&a.currentTime>0;});
  await page.evaluate(()=>{window.__testAudio=document.querySelector("audio");});
  await bar.getByRole("button",{name:"Schowaj odtwarzacz"}).click();
  assert.equal(await bar.getByRole("button",{name:"Pokaż odtwarzacz"}).isVisible(),true);
  await page.getByRole("button",{name:"Menu",exact:true}).click();
  await page.getByRole("dialog").getByRole("link",{name:"Biblioteka",exact:true}).click();
  await page.waitForURL(url => url.pathname.replace(/\/$/, "") === "/biblioteka", {waitUntil:"domcontentloaded"}).catch((error)=>{console.error("Actual URL after navigation:",page.url());throw error;});
  await page.getByRole("heading",{name:"Biblioteka TNB",exact:true}).waitFor();
  await page.waitForFunction(()=>document.querySelector("audio")===window.__testAudio&&!window.__testAudio.paused);
  await bar.getByRole("button",{name:"Pokaż odtwarzacz"}).click();
  await bar.getByRole("button",{name:"Rozwiń odtwarzacz"}).click();
  const timer = bar.getByRole("combobox",{name:"Wyłącznik czasowy"});
  await timer.selectOption("20");
  assert.equal(await timer.inputValue(),"active");
  await timer.selectOption("-1");
  assert.equal(await timer.inputValue(),"-1");
  await bar.getByRole("combobox",{name:"Prędkość odtwarzania"}).selectOption("1.5");
  assert.equal(await page.locator("audio").evaluate(a=>a.playbackRate),1.5);
  await bar.getByRole("button",{name:"Przewiń 30 sekund"}).click();
  assert.ok(await page.locator("audio").evaluate(a=>a.currentTime)>=29);
  await bar.getByRole("button",{name:"Zakończ odtwarzanie"}).click();
  await bar.waitFor({state:"detached"});
  assert.equal(await page.locator("audio").evaluate(a=>a.paused&&!a.getAttribute("src")),true);
  await page.goto(new URL("/podcast",base).href);
  await page.getByRole("button",{name:"Kontynuuj słuchanie",exact:true}).click();
  await page.getByRole("button",{name:"Kontynuuj",exact:true}).click();
  await page.waitForFunction(()=>{const a=document.querySelector("audio");return a&&!a.paused&&a.currentTime>=29;});
  await bar.getByRole("button",{name:"Zakończ odtwarzanie"}).click();
  withChannels=true;
  await page.setViewportSize({width:1366,height:850});
  await page.goto(new URL("/podcast",base).href);
  for(const [name,title] of [["Muzyka","Test muzyki"],["Wideo","Test wideo"],["YouTube","Test kanału"],["Podcasty","Testowy odcinek audio"]]){
    await nav.getByRole("button",{name,exact:true}).click();
    await page.getByText(title,{exact:true}).first().waitFor();
    if(name==="YouTube"){
      await page.getByText(title,{exact:true}).first().click();
      const film = page.locator("#ogladaj");
      await film.getByText("Ustawienia cookies").click();
      assert.deepEqual(external,[]);
      await settingsDialog.getByRole("checkbox",{name:/YouTube/}).check();
      await settingsDialog.getByText("Zapisz wybór").click();
      await film.locator("iframe").waitFor({state:"attached"});
      await page.locator("footer").getByText("Ustawienia cookies",{exact:true}).first().click();
      await settingsDialog.getByRole("checkbox",{name:/YouTube/}).uncheck();
      await settingsDialog.getByText("Zapisz wybór").click();
      assert.equal(await film.locator("iframe").count(),0);
      console.log("OK: YouTube blocked before opt-in and removed after withdrawal");
    }
    for(const other of ["Test muzyki","Test wideo","Test kanału","Testowy odcinek audio"]){
      if(other!==title) assert.equal(await page.getByText(other,{exact:true}).count(),0);
    }
  }
  console.log("OK: podcast, music, manual video and YouTube catalogues are separate.");
  await page.getByRole("button",{name:"Kontynuuj",exact:true}).first().click();
  await bar.getByRole("button",{name:"Rozwiń odtwarzacz"}).click();
  await page.waitForFunction(()=>!document.querySelector("audio").paused);
  if(await page.evaluate(()=>!!window.documentPictureInPicture)){
    await bar.getByRole("button",{name:"Otwórz w małym oknie"}).click();
    await page.waitForFunction(()=>window.documentPictureInPicture.window?.document.body.innerText.includes("Pauza") || document.body.innerText.includes("Przeglądarka nie otworzyła okna"),undefined,{timeout:6000});
    if(await page.evaluate(()=>!!window.documentPictureInPicture.window)){
      await page.evaluate(()=>[...window.documentPictureInPicture.window.document.querySelectorAll("button")].find(b=>b.innerText==="Pauza").click());
      await page.waitForFunction(()=>document.querySelector("audio").paused);
      await bar.getByRole("button",{name:"Zamknij okno"}).click();
      await page.waitForFunction(()=>!window.documentPictureInPicture.window);
      console.log("OK: native Document PiP opened, paused source audio and closed.");
    } else console.log("Document PiP denied by browser, fallback displayed.");
  } else console.log("Document PiP unavailable in this test browser.");
  await bar.getByRole("button",{name:"Zakończ odtwarzanie"}).click();
  console.log("OK: favorites retained, filtered and removed; playback resumes after navigation.");
  await page.locator("footer").getByText("Ustawienia cookies",{exact:true}).first().click();
  await settingsDialog.getByText("Akceptuję wszystkie").click();
  await page.locator('link[href*="fonts.googleapis.com"]').waitFor({state:"attached"});
  await page.locator("footer").getByText("Ustawienia cookies",{exact:true}).first().click();
  assert.equal(await settingsDialog.locator("input:checked").count(),4);
  await settingsDialog.getByText("Tylko niezbędne").click();
  await page.locator('link[href*="fonts.googleapis.com"]').waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("tnb-podcast-progress:"))),false);
  console.log("OK: accept all, revoke fonts and erase device progress");
  console.log("OK: actual audio plays, survives SPA navigation while collapsed, supports seek/speed, and stops.");
} finally { await browser.close(); }
