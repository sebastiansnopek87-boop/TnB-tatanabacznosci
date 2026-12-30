// Local preview only. All remote requests are intercepted in this disposable context.
import assert from "node:assert/strict";
const { chromium, webkit, devices } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = "http://127.0.0.1:4173";
const profile = process.env.TNB_PROFILE;
const device = profile ? devices[profile] : undefined;
if (profile) assert.ok(device,profile);
const safari = device?.defaultBrowserType === "webkit";
const browser = await (safari ? webkit : chromium).launch();
const user = { id:"00000000-0000-4000-8000-000000000022", email:"editor@example.test", email_confirmed_at:"2026-01-01T00:00:00Z", user_metadata:{}, app_metadata:{} };
const stamp = new Date().toISOString();
const settings = { platform_name:"TnB", maintenance_enabled:false, maintenance_message:"Zapowiedź",
  notice_enabled:false, updated_at:stamp, module_visibility:{}, brand_settings:{logo:"brand/main.png",header_image:"brand/header.png",show_slogan:false} };
const record = {id:user.id, slug:"test", title:"Opublikowana", intro:"", status:"published", updated_at:stamp, system_key:null,
  sections:[{id:"s1",kind:"text",heading:"Nagłówek",body:"Treść",image:null,items:[],buttons:[]}],seo_title:"",seo_description:""};
const errors = [];
const webinar = {id:user.id,kind:"online",title:"Test webinaru",slug:"proba-webinaru",starts_at:new Date(Date.now()+172800000).toISOString(),ends_at:null,registration_open:true,requires_login:false,requires_approval:false,capacity:null,taken:0,description:"Opis",rules:"",equipment:"",preparation:"",org_notes:"",host:"Sebastian",fee_info:"",summary:"Opis",join_open_minutes:60};
let enrolled=false;
let booking,meetingLink=null,seen=false,brief=null,paidCalls=0;
const testDay = new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Warsaw"});
const testTime = testDay+"T12:00:00.000Z";
const page = await browser.newPage({...device,serviceWorkers:"block"});
try {
  page.setDefaultTimeout(7500);
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", event => { if (event.type() === "error") console.error("preview",event.text().slice(0,200)); });
  let project, original, edited;
  const sample = Buffer.from(await page.evaluate(()=>{
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 100;
    const c = canvas.getContext("2d");
    c.fillStyle="white"; c.fillRect(0,0,100,100);
    c.fillStyle="#a67830"; c.beginPath(); c.arc(50,50,35,0,Math.PI*2); c.fill();
    c.fillStyle="white"; c.fillRect(42,42,16,16);
    return canvas.toDataURL().split(",")[1];
  }),"base64");
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === base) return route.continue();
    if (!url.pathname.match(/^\/(rest|functions|auth|storage)\/v1\//)) return route.abort();
    project = url.hostname.split(".")[0];
    const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, accept-profile, x-supabase-api-version","Access-Control-Allow-Methods":"GET,POST,OPTIONS,PUT"};
    const reply = json => route.fulfill({json,headers});
    if (req.method() === "OPTIONS") return reply({});
    if (url.pathname.endsWith("/auth/v1/token")) return reply({
      access_token:"isolated-fixture",refresh_token:"fixture",expires_in:3600,token_type:"bearer",
      user:{...user,user_metadata:{first_name:"Sebastian"}}
    });
    if (url.pathname.endsWith("/auth/v1/user")) { console.log("fixture account"); return reply(user); }
    if (url.pathname.endsWith("/articles") || url.pathname.endsWith("/article_categories")) return reply([]);
    if (url.pathname.endsWith("/rpc/community_alerts")) return reply([]);
    if (url.pathname.endsWith("/rpc/has_role")) return reply(true);
    if (url.pathname.endsWith("/platform_settings")) return reply(settings);
    if (url.pathname.startsWith("/storage/v1/object/upload/sign/")) {
      if(url.pathname.endsWith("/brand/edit.png")) edited=req.postDataBuffer();
      else original=req.postDataBuffer();
      return reply({ok:true});
    }
    if (url.pathname.endsWith("/tnb-brand") && req.method()==="GET")
      return route.fulfill({headers,contentType:"image/png",body:url.searchParams.get("file")==="edit.png" ? edited : sample});
    if (url.pathname.endsWith("/storage/v1/original")) return route.fulfill({headers,contentType:"image/png",body:original});
    if (req.resourceType() === "image") return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>'});
    const body = req.postData() && req.headers()["content-type"]?.includes("json") ? req.postDataJSON() : {};
    console.log("fixture",url.pathname,body?.action ?? req.method());
    if(url.pathname.endsWith("/tnb-alerts")){
      if(body.action==="read"){seen=true;return reply({ok:true});}
      return reply({items:[{id:user.id,seen,message:"Zmiana linku testowego",created_at:stamp}],unread:seen?0:1});
    }
    switch(body?.action) {
      case "listMeetings": return reply([webinar,{...webinar,id:"in-person",kind:"live",slug:"piknik",title:"Piknik rodzinny",location:"Rzeszów",venue_name:"Park"}]);
      case "getMeeting":return reply(webinar);
      case "getMyRegistration":return route.fulfill({headers,contentType:"application/json",body:"null"});
      case "registerForMeeting":enrolled=body.data.consent===true&&body.data.email==="";return reply({status:"approved",token:user.id});
      case "getRegistrationByToken":return reply({...webinar,status:"approved",hasEmail:false,account:true,canCancel:false,joinOpensAt:new Date(Date.now()+169200000).toISOString()});
      case "getEditorDashboard": return reply({aiConfigured:true,model:"test",pending:0,approved:1});
      case "listMaterials": return reply([]);
      case "listSources": return reply([{id:user.id,status:"approved",title:"Notatka autora",content:"Test źródła"}]);
      case "previewCreateMaterial": brief=body.data;return reply({ok:true,sources:[{id:user.id,title:"Notatka autora",usage:"full",excerpt:"Test źródła"}],duplicates:[]});
      case "startMaterial": case "writeMaterial": case "generateMaterialImage":paidCalls++;return reply({ok:false});

      case "listMyPurchases": case "listMySaved": return reply([]);
      case "listMyBookings": return reply([{id:"call",booking_number:"TEST",status:"booked",starts_at:testTime,ends_at:new Date(Date.now()+86400000).toISOString(),meeting_link:meetingLink,topic:""}]);
      case "listMyRegistrations": return reply(["approved","pending","cancelled"].map(status=>({id:status,kind:"online",title:"Webinar "+status,starts_at:testTime,slug:null,ended:false,status,meetingCancelled:false,link:null})));
      case "getConsultSlots": return reply([{date:testDay,slots:[testTime]}]);
      case "createConsultBooking": booking=body.data; return reply({token:user.id});
      case "getBookingByToken": return reply({number:"TEST",link:meetingLink,status:"booked",starts_at:testTime,ends_at:testDay+"T12:30:00Z",confirmation:"no_email",account:true});
      case "createBrandUpload": return reply({bucket:"media",path:"brand/edit.png",token:"fixture"});
      case "createMediaUpload": return reply({bucket:"media",path:"2026/12/"+body.data.name,token:"fixture"});
      case "finalizeBrandUpload": case "finalizeMediaUpload": return reply({ok:true});
      case "listMedia": return reply({rows:original ? [{bucket:"media",file:"tnb-oryginal-edit-test.png",path:"2026/12/tnb-oryginal-edit-test.png"}] : []});
      case "getMediaDetail": return reply({preview:url.origin+"/storage/v1/original"});
      case "getNotificationOverview": return reply({provider:{connected:true},settings:{delivery_mode:"test"}});
      case "adminListTemplates": return reply([]);
      case "getPlatformSettings": return reply({settings,canEdit:true,email:{}});
      case "saveIntro": settings.entry_intro = {...body.intro,revision:"saved"}; return reply(settings.entry_intro);
      case "getBrandSettings": return reply({settings:settings.brand_settings,canEdit:true});
      case "saveBrandSettings": settings.brand_settings = body.settings; return reply({ok:true});
      case "getPublicPage":
        if(body.data.slug==="tnb-uklad-menu")return reply({...record,slug:body.data.slug,sections:[{...record.sections[0],kind:"home_quicknav",items:[{title:"Zobacz podcast",href:"/podcast",body:""}]}]});
        if(body.data.slug==="tnb-uklad-artykuly")return reply({...record,slug:body.data.slug,sections:[{...record.sections[0],heading:"Nad listą artykułów"},{...record.sections[0],id:"s2",heading:"Pod listą artykułów",settings:{studioSlot:"below"}}]});
        if(body.data.slug)return reply(null);
        return reply({...record,slug:body.data.key,sections:[{
        ...record.sections[0], kind:"cta", heading:"Twój pierwszy krok",
        body:"Zajrzyj do społeczności. Jeśli zechcesz uczestniczyć aktywnie, możesz założyć konto.",
        buttons:[{label:"Przeczytaj artykuły",href:"/artykuly"},{label:"Załóż konto",href:"/auth?tryb=rejestracja"},{label:"Poznaj społeczność",href:"/spolecznosc"}]
      }]});
      case "adminSavePage":
        assert.equal(body.data.slug,"nowa-strona");
        assert.equal(body.data.sections.length,0);
        Object.assign(record,body.data,{id:user.id,status:"draft",draft:null});
        return reply({id:user.id});
      case "adminContentBin":
        assert.equal(body.data.kind,"pages");
        return reply([]);
      case "adminListPages": return reply([record]);
      case "adminGetPage": return reply(record);
      case "adminSaveDraft":
        record.draft = body.data.draft;
        record.draft_updated_at = new Date().toISOString();
        return reply({savedAt:record.draft_updated_at});
      default: return reply({});
    }
  });
  if (!profile) await page.setViewportSize({width:390,height:844});
  settings.entry_intro={mode:"both",seconds:4,kind:"logo"};
  await Promise.all([page.waitForResponse(r => r.url().includes("/platform_settings")),page.goto(base+"/auth")]);
  assert.ok(project);
  const scene=page.locator("dialog.tnb-intro[open]");
  async function skipIntro(){
    const box=await scene.locator("button").boundingBox();
    assert.ok(box && box.width>0 && box.height>0);
    const x=box.x+box.width/2,y=box.y+box.height/2;
    if (device?.hasTouch) await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    await scene.waitFor({state:"detached",timeout:1200});
  }
  await scene.waitFor();
  await page.waitForFunction(()=> {
    const mark=document.querySelector("dialog .ti-mark");
    return mark && mark.getBoundingClientRect().width>125 && Number(getComputedStyle(mark).opacity)>0.5;
  },null,{polling:50});
  assert.equal(await scene.evaluate(el=>el.getBoundingClientRect().height>=innerHeight-2),true);
  if (profile) await page.waitForFunction(()=>document.querySelector("dialog.tnb-intro img")?.naturalWidth>0);
  await skipIntro();
  assert.equal(await page.evaluate(()=>localStorage.getItem("tnb:intro:visit")), "1");
  await page.reload();
  await page.locator("#email").waitFor();
  await page.waitForTimeout(500);
  assert.equal(await scene.count(),0,"No greeting on reload");
  await page.goto(base+"/");
  await page.locator("main").first().waitFor();
  await page.waitForTimeout(500);
  assert.equal(await scene.count(),0,"No greeting on a repeat visit");
  // Simulate a fresh browser for the independent reduced-motion case.
  await page.evaluate(()=>localStorage.removeItem("tnb:intro:visit"));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto(base+"/");
  await scene.waitFor();
  assert.equal(await scene.getAttribute("data-still"),"true");
  assert.equal(await scene.locator(".ti-mark").evaluate(el=>getComputedStyle(el).animationName),"none");
  await scene.waitFor({state:"detached"});
  await page.emulateMedia({reducedMotion:"no-preference"});
  settings.entry_intro={mode:"login"};
  console.log("OK: opening, visible logo, skip, accessible still greeting",profile || "Chromium");
  if (profile) {
    await page.goto(base+"/auth?powrot=%2Fadmin%2Fustawienia");
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill("isolated-fixture");
    await page.locator("#password").press("Enter");
    await scene.waitFor();
    await scene.waitFor({state:"detached"});
    await page.locator("#animacja").waitFor();
    console.log("OK: "+profile+" password sign-in");
    await page.goto(base+"/spotkania?forma=live");
    await page.getByRole("button",{name:"Tylko niezbędne",exact:true}).click();
    const cards=page.locator("main article");
    await cards.getByText("Piknik rodzinny",{exact:true}).waitFor();
    assert.equal(await cards.count(),1);
    assert.ok(await cards.getByText("Rzeszów · Park").isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const filters=page.getByRole("navigation",{name:"Forma spotkania"});
    await filters.getByText("Webinary").click();
    await cards.getByText("Test webinaru",{exact:true}).waitFor();
    assert.equal(await cards.count(),1);
    await filters.getByText("Wszystkie").click();
    await cards.getByText("Piknik rodzinny",{exact:true}).waitFor();
    assert.equal(await cards.count(),2);
    console.log("OK: live events, city, webinars and all meetings",profile);
    await browser.close();
    process.exit(0);
  }
  await page.setViewportSize({width:1280,height:800});
  await page.goto(base+"/auth");
  const mark=page.locator('img[alt="Tata Na Baczności"]').first();
  await mark.waitFor();
  await page.waitForFunction(()=>document.querySelector('img[alt="Tata Na Baczności"]')?.getAttribute("src")?.includes("main.png"));
  assert.ok((await mark.boundingBox()).width>=160);
  settings.maintenance_enabled=true;
  await page.goto(base+"/");
  const story=page.locator(".launch-story");
  await story.waitFor();
  for(const [width,height] of [[1440,900],[820,1180],[390,844],[320,700]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.locator(".launch-grid").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"launch width "+width);
    assert.ok((await story.locator("img").boundingBox()).width>=120);
  }
  await story.getByRole("button",{name:"Ojcostwo"}).click();
  await story.getByText(/Tato, masz chwilę/).waitFor();
  assert.equal(await page.locator("#premiera form").count(),1);
  settings.maintenance_enabled=false;
  await page.setViewportSize({width:1280,height:800});
  console.log("OK: login logo, launch preview and waitlist at four viewport sizes");
  const cta = page.locator("section").filter({hasText:"Twój pierwszy krok"}).last();
  const signup = cta.getByRole("link",{name:/załóż konto/i});
  await page.goto(base+"/o-tnb");
  await signup.waitFor();
  assert.match(await cta.innerText(), /możesz założyć konto/i);
  await page.setViewportSize({width:390,height:844});
  await page.goto(base+"/auth?powrot=%2Fadmin%2Fustawienia");
  await page.locator("#email").fill(user.email);
  await page.locator("#password").fill("isolated-fixture");
  await page.locator("#password").press("Enter");
  await page.locator("dialog.tnb-intro[open]").waitFor();
  await page.locator("dialog.tnb-intro").waitFor({state:"detached"});
  await page.locator("#animacja").waitFor();
  await page.reload();
  await page.locator("#animacja").waitFor();
  assert.equal(await page.locator("dialog.tnb-intro").count(),0);
  await page.setViewportSize({width:1280,height:800});
  console.log("OK: mobile password login, automatic closing and no repeat on reload");
  await page.addInitScript(({project,user})=>localStorage.setItem("sb-"+project+"-auth-token", JSON.stringify({
    access_token:"isolated-fixture",refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,user
  })),{project,user});
  for (const path of ["/o-tnb","/moja-historia"]) {
    await page.goto(base+path);
    await page.getByText("Wyloguj",{exact:true}).first().waitFor({state:"attached"});
    await cta.getByRole("link",{name:/poznaj społeczność/i}).waitFor();
    assert.equal(await cta.locator("a").count(),2);
    assert.doesNotMatch(await cta.innerText(), /załóż konto|założyć konto/i);
  }
  console.log("OK: guest registration visible, signed-in CMS registration hidden on both pages");
  await page.goto(base+"/admin/ustawienia");
  const intro = page.locator("#animacja");
  const mode = intro.locator("select").first();
  await intro.getByText("Podgląd animacji").click();
  await page.locator("dialog.tnb-intro[open]").waitFor();
  await page.keyboard.press("Escape");
  await mode.selectOption("load");
  await intro.getByText("Zapisz animację").click();
  await page.getByText("Animacja wejścia zapisana.").waitFor();
  assert.equal(settings.entry_intro.mode,"load");
  await page.reload();
  await mode.waitFor();
  assert.equal(await mode.inputValue(),"load");
  assert.equal(await scene.count(),0,"Saving settings must not replay the greeting");
  await intro.getByText("Podgląd animacji").click();
  await page.locator("dialog.tnb-intro button").click();
  await mode.selectOption("login");
  await intro.getByText("Zapisz animację").click();
  await page.getByText("Animacja wejścia zapisana.").waitFor();
  console.log("OK: entry preview, dismissal, save and full page reload");
  const header = page.getByAltText("Znak w nagłówku");
  await header.waitFor();
  assert.match(await header.getAttribute("src"),/header.png/);
  await page.locator("#pn").fill("Niezapisany tekst");
  await page.getByText("Użyj logo także w nagłówku",{exact:true}).click();
  assert.match(await header.getAttribute("src"),/main.png/);
  await page.getByText("Zapisz wygląd marki",{exact:true}).click();
  await page.getByText("Wyświetlasz zapisaną wersję marki",{exact:true}).waitFor();
  assert.equal(settings.brand_settings.header_image,"");
  assert.equal(await page.locator("#pn").inputValue(),"Niezapisany tekst");
  console.log("reload",page.url());
  await page.reload();
  await header.waitFor();
  assert.match(await header.getAttribute("src"),/main.png/);
  await page.setViewportSize({width:390,height:844});
  const edit = page.getByRole("button",{name:"Edytuj – Logo strony",exact:true});
  await edit.click();
  const dialog = page.getByRole("dialog",{name:"Logo strony"});
  await dialog.getByText("Dopasuj okrągłe logo").click();
  await dialog.getByText("Kwadrat",{exact:true}).click();
  await page.waitForFunction(()=>{
    const c=document.querySelector("dialog canvas")?.getContext("2d");
    return c && c.getImageData(0,0,1,1).data[3]===0 && c.getImageData(256,256,1,1).data[3]===255;
  });
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await dialog.getByText("Koło",{exact:true}).click();
  await dialog.getByText("Zastosuj kadr",{exact:true}).click();
  await dialog.waitFor({state:"hidden"});
  assert.deepEqual(original,sample);
  assert.ok(edited && edited.length>100);
  await page.getByText("Zapisz wygląd marki",{exact:true}).click();
  await page.getByText("Wyświetlasz zapisaną wersję marki",{exact:true}).waitFor();
  assert.equal(settings.brand_settings.logo,"brand/edit.png");
  await page.reload();
  await edit.click();
  await page.getByText("Otwórz oryginał",{exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("dialog canvas")?.getContext("2d").getImageData(0,0,1,1).data[3]===255);
  await dialog.getByText("Anuluj",{exact:true}).click();
  console.log("OK: 390px logo crop, transparent border, enclosed white center, PNG save and original reload");
  await page.setViewportSize({width:1280,height:800});
  await page.goto(base+"/admin/strony");
  await page.locator("summary").filter({hasText:"Kosz (0)"}).first().waitFor();
  await page.getByText("Formularz",{exact:true}).click();
  const title = page.locator("label").filter({hasText:/^Tytuł strony/}).locator("input");
  await title.fill("Nowy szkic");
  await page.getByText("Wygląd sekcji",{exact:true}).click();
  await page.locator("label").filter({hasText:"Krój pisma"}).locator("select").selectOption("serif");
  await page.getByText("Zapisz szkic",{exact:true}).click();
  await page.getByText(/Szkic zapisany. Aby pokazać/).first().waitFor();
  console.log("reload",page.url());
  await page.reload();
  await page.getByText("Formularz",{exact:true}).click();
  assert.equal(await title.inputValue(),"Nowy szkic");
  assert.equal(record.title,"Opublikowana");
  assert.equal(record.draft.sections[0].settings.tnbFont,"serif");
  await page.getByText("Edytuj wizualnie",{exact:true}).click();
  await page.frameLocator("iframe").locator(".tnbFont").first().waitFor({state:"attached"});
  const frame=page.frameLocator("iframe");
  await frame.getByText("Nagłówek",{exact:true}).first().click();
  await page.getByText(/Układ i rozmiar/).click();
  const width=page.getByRole("slider",{name:"Szerokość",exact:true});
  await width.press("ArrowLeft");
  await frame.locator(".studiowidth").waitFor();
  await page.getByRole("button",{name:"Telefon",exact:true}).click();
  await width.press("ArrowLeft");
  await page.getByText("Zapisz szkic",{exact:true}).click();
  await page.getByText(/Zapisano wersję roboczą/).first().waitFor();
  const styles=record.draft.sections[0].settings;
  assert.equal(JSON.parse(styles.layoutdesktop).width,99);
  assert.equal(JSON.parse(styles.layoutphone).width,98);
  assert.equal(record.sections[0].settings,undefined);
  await page.getByRole("button",{name:"Pytanie FAQ",exact:true}).click();
  await frame.getByText("Wstaw tutaj: Pytanie FAQ",{exact:true}).last().click();
  await page.getByLabel("Treść nagłówka lub przycisku").fill("Czy mogę słuchać?");
  await page.getByLabel("Treść elementu",{exact:true}).fill("Tak, możesz.");
  await page.getByRole("button",{name:"+ Przycisk",exact:true}).click();
  await page.getByRole("button",{name:"← Wcześniej"}).click();
  await frame.getByText("Czy mogę słuchać?",{exact:true}).waitFor();
  await page.getByText("Zapisz szkic",{exact:true}).click();
  await page.getByText("← Strony",{exact:true}).click();
  assert.equal(record.draft.sections[1].items[1].title,"Czy mogę słuchać?");
  assert.equal(record.draft.sections[1].items[0].href,"/o-tnb");
  assert.equal(record.sections.length,1);
  console.log("OK: inserted FAQ, edited content, added button and changed order");
  await page.getByLabel("Nazwa strony",{exact:true}).fill("Nowa strona");
  await page.getByLabel("Adres po /strony/").fill("nowa-strona");
  await page.getByText("Utwórz szkic w kreatorze",{exact:true}).click();
  await page.getByText("Elementy do łączenia",{exact:true}).waitFor();
  assert.equal(record.status,"draft");
  assert.equal(record.slug,"nowa-strona");
  console.log("OK: created new draft and entered visual builder");
  console.log("OK: independent desktop and mobile section widths, draft only");
  await page.goto(base+"/o-tnb");
  await page.getByRole("button",{name:"Menu",exact:true}).click();
  await page.getByRole("link",{name:/Zobacz podcast/i}).waitFor();
  await page.goto(base+"/artykuly");
  await page.getByText("Nad listą artykułów",{exact:true}).first().waitFor();
  await page.getByText("Pod listą artykułów",{exact:true}).first().waitFor();
  console.log("OK: published menu and module slots");
  settings.maintenance_enabled = true;
  await page.goto(base+"/artykuly");
  await page.getByText(/^Tryb przedpremierowy jest włączony/).waitFor();
  await page.getByRole("heading",{name:"Artykuły",exact:true}).waitFor();
  for (const [width,height] of [[390,844],[1024,768],[1440,900]]) {
    await page.setViewportSize({width,height});
    const banner = await page.getByText(/^Tryb przedpremierowy jest włączony/).boundingBox();
    const nav = await page.locator("header").first().boundingBox();
    assert.ok(banner.y >= 0 && banner.y + banner.height <= nav.y + 1, "banner visible above navigation at "+width);
    assert.equal(await page.locator("main").getByText("Artykuły",{exact:true}).count(),1);
    const gap = await page.getByRole("heading",{name:"Artykuły",exact:true}).evaluate(el =>
      el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top);
    assert.ok(gap <= 32, "compact heading at "+width);
  }
  console.log("OK: prelaunch message and compact heading at phone, tablet and desktop widths");
  await page.goto(base+"/spotkania/rozmowa-1-1");
  const cal=page.getByRole("group",{name:/Kalendarz:/});
  const day=cal.locator("button:enabled").first();
  await day.waitFor();
  for(const [width,height] of [[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});
    const rect=await cal.boundingBox();
    assert.ok(rect.width>300 && rect.y+rect.height<=height,JSON.stringify(rect));
    assert.equal(await cal.locator('[aria-pressed=true]').count(),0);
    assert.ok((await day.boundingBox()).height>=40);
  }
  await day.click();
  const hour=page.getByRole("button",{name:/^\d{2}:00$/});
  await hour.click();
  await page.getByLabel("Temat rozmowy").fill("Test");
  await page.getByText("Zmień termin",{exact:true}).click();
  await hour.click();
  assert.equal(await page.getByLabel("Temat rozmowy").inputValue(),"Test");
  await page.getByLabel("Temat rozmowy").fill("");
  const submit=page.getByRole("button",{name:"Potwierdzam rezerwację"});
  await submit.click();
  await page.getByText("Potwierdź zapoznanie się z informacją o przetwarzaniu danych.").waitFor();
  assert.equal(booking,undefined);
  await page.getByRole("checkbox",{name:/Zapoznałem/}).check();
  await submit.click();
  await page.getByRole("textbox",{name:"Prywatny adres rezerwacji",exact:true}).waitFor();
  const calendar = page.getByRole("link",{name:/Dodaj do kalendarza/});
  const readIcs = async () => decodeURIComponent((await calendar.getAttribute("href")).split(",")[1]).replace(/\r\n /g,"");
  const file=await readIcs();
  assert.ok(file.includes("BEGIN:VEVENT") && file.includes("DTSTART:"+testDay.replaceAll("-","")+"T120000Z"));
  assert.ok(!file.includes(user.id) && !file.includes(user.email) && !file.includes("URL:"));
  await page.getByRole("checkbox",{name:/Dołącz prywatny/}).check();
  assert.ok((await readIcs()).includes("URL:"+base+"/spotkania/rezerwacja/"+user.id));
  const join=page.getByRole("link",{name:"Dołącz do rozmowy"});
  assert.equal(await join.count(),0);
  meetingLink="https://example.test/meeting";
  await page.getByRole("button",{name:"Odśwież status"}).click();
  await join.waitFor();
  assert.equal(await join.getAttribute("href"),meetingLink);
  console.log("OK: private calendar export and updated meeting link");
  assert.ok(booking.consent && !booking.email && !booking.first_name && !booking.topic && !booking.reason && !booking.question);
  console.log("OK: compact calendar, no preselection, resuming form, required consent, booking without email");
  await page.goto(base+"/moje-tnb");
  const personal = page.locator("#moj-kalendarz");
  await personal.getByText("Webinar approved").waitFor();
  await personal.getByText("Webinar pending").waitFor();
  assert.equal(await personal.getByText("Webinar cancelled").count(),0);
  assert.equal(await personal.getByText("Dołącz na Zoomie").getAttribute("href"),meetingLink);
  await personal.getByRole("button",{name:/liczba spotkań: 3/}).click();
  await personal.getByRole("button",{name:"Następny miesiąc"}).click();
  await personal.getByText(/Brak zapisów/).waitFor();
  await personal.getByText("Najbliższe terminy").click();
  await personal.getByText("Webinar approved").waitFor();
  assert.ok(await personal.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  console.log("OK: combined calendar, Zoom link, pending and excluded cancelled events, mobile navigation");
  const bell=page.getByRole("button",{name:"Powiadomienia, nieprzeczytane: 1",exact:true});
  await bell.waitFor();
  assert.equal(await bell.locator("span").textContent(),"1");
  assert.equal(await page.locator("#powiadomienia").count(),0);
  await bell.click();
  await page.getByRole("button",{name:"Oznacz jako przeczytane",exact:true}).first().click();
  await page.locator('button[aria-label="Powiadomienia, nieprzeczytane: 0"]').waitFor({state:"attached"});
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Powiadomienia, nieprzeczytane: 0",exact:true}).waitFor();
  assert.equal(seen,true);
  const accountNav=page.getByRole("navigation",{name:"Moje TnB",exact:true});
  await accountNav.getByText("Zakupy i przesyłki",{exact:true}).click();
  await page.getByRole("heading",{name:"Zakupy i przesyłki",exact:true}).waitFor();
  await accountNav.getByText("Moje materiały",{exact:true}).click();
  await page.getByRole("heading",{name:"Moje materiały",exact:true}).waitFor();
  assert.equal(await page.locator("#moj-kalendarz").count(),0);
  await page.goto(base+"/admin/asystent-ai");
  await page.getByLabel("Temat artykułu",{exact:true}).fill("Rozmowa z synem");
  await page.getByLabel("Notatka autora").check();
  await page.getByRole("button",{name:"Sprawdź zlecenie"}).click();
  await page.getByRole("button",{name:"Utwórz szkic z grafiką"}).waitFor();
  assert.deepEqual(brief.sourceIds,[user.id]);
  assert.equal(paidCalls,0);
  await page.getByRole("button",{name:"Wróć do edycji"}).click();
  assert.equal(await page.getByLabel("Temat artykułu",{exact:true}).inputValue(),"Rozmowa z synem");
  console.log("OK: editorial source selection and review without generation");
  await page.goto(base+"/spotkania/proba-webinaru");
  const form=page.locator("form").filter({hasText:"Zapisz się na webinar"});
  await form.waitFor();
  for(const [width,height] of [[1440,900],[1024,768],[390,844]]){
    await page.setViewportSize({width,height});
    assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"webinar form width "+width);
  }
  await form.locator('input[type="email"]').fill("");
  await form.locator('input[autocomplete="name"]').fill("");
  await form.locator('button[type="submit"]').click();
  await form.getByText("Zaakceptuj wymagane zgody.").waitFor();
  assert.equal(enrolled,false);
  await form.locator('input[type="checkbox"]').check();
  await form.locator('button[type="submit"]').click();
  await page.getByRole("heading",{name:/Udział potwierdzony/i}).first().waitFor();
  assert.equal(enrolled,true);
  assert.equal(await page.getByRole("button",{name:/rezygnuj|anuluj/i}).count(),0);
  const webinarCal=decodeURIComponent(await page.locator('a[download="Webinar-TnB.ics"]').getAttribute("href"));
  assert.ok(webinarCal.includes("TRIGGER:-PT24H")&&webinarCal.includes("TRIGGER:-PT1H")&&!webinarCal.includes(user.id));
  console.log("OK: webinar responsive form, consent, optional fields, confirmation without withdrawal and two private calendar alarms");
  assert.deepEqual(errors,[]);
  console.log("OK: admin header override, independent unsaved fields, reload, CMS draft and visual appearance");
} catch (error) { console.error(errors,page.url(),(await page.locator("body").innerText()).slice(0,600)); throw error; } finally { await browser.close(); }
