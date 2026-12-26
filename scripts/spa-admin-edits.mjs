// Local preview only. All remote requests are intercepted in this disposable context.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = "http://127.0.0.1:4173";
const browser = await chromium.launch();
const user = { id:"00000000-0000-4000-8000-000000000022", email:"editor@example.test", email_confirmed_at:"2026-01-01T00:00:00Z", user_metadata:{}, app_metadata:{} };
const stamp = new Date().toISOString();
const settings = { platform_name:"TnB", maintenance_enabled:false, maintenance_message:"Zapowiedź",
  notice_enabled:false, updated_at:stamp, module_visibility:{}, brand_settings:{logo:"brand/main.png",header_image:"brand/header.png",show_slogan:false} };
const record = {id:user.id, slug:"test", title:"Opublikowana", intro:"", status:"published", updated_at:stamp, system_key:null,
  sections:[{id:"s1",kind:"text",heading:"Nagłówek",body:"Treść",image:null,items:[],buttons:[]}],seo_title:"",seo_description:""};
const errors = [];
const page = await browser.newPage({serviceWorkers:"block"});
try {
  page.setDefaultTimeout(7500);
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", event => { if (event.type() === "error") console.error("preview",event.text().slice(0,200)); });
  let project;
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === base) return route.continue();
    if (!url.pathname.match(/^\/(rest|functions|auth|storage)\/v1\//)) return route.abort();
    project = url.hostname.split(".")[0];
    const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info, accept-profile, x-supabase-api-version","Access-Control-Allow-Methods":"GET,POST,OPTIONS,PUT"};
    const reply = json => route.fulfill({json,headers});
    if (req.method() === "OPTIONS") return reply({});
    if (url.pathname.endsWith("/auth/v1/user")) { console.log("fixture account"); return reply(user); }
    if (url.pathname.endsWith("/rpc/has_role")) return reply(true);
    if (url.pathname.endsWith("/platform_settings")) return reply(settings);
    if (req.resourceType() === "image") return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>'});
    const body = req.postData() && req.headers()["content-type"]?.includes("json") ? req.postDataJSON() : {};
    console.log("fixture",url.pathname,body?.action ?? req.method());
    switch(body?.action) {
      case "getNotificationOverview": return reply({provider:{connected:true},settings:{delivery_mode:"test"}});
      case "adminListTemplates": return reply([]);
      case "getPlatformSettings": return reply({settings,canEdit:true,email:{}});
      case "getBrandSettings": return reply({settings:settings.brand_settings,canEdit:true});
      case "saveBrandSettings": settings.brand_settings = body.settings; return reply({ok:true});
      case "adminListPages": return reply([record]);
      case "adminGetPage": return reply(record);
      case "adminSaveDraft":
        record.draft = body.data.draft;
        record.draft_updated_at = new Date().toISOString();
        return reply({savedAt:record.draft_updated_at});
      default: return reply({});
    }
  });
  await Promise.all([page.waitForResponse(r => r.url().includes("/platform_settings")),page.goto(base+"/auth")]);
  assert.ok(project);
  await page.addInitScript(({project,user})=>localStorage.setItem("sb-"+project+"-auth-token", JSON.stringify({
    access_token:"isolated-fixture",refresh_token:"fixture",expires_at:Math.floor(Date.now()/1000)+3600,user
  })),{project,user});
  await page.goto(base+"/admin/ustawienia");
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
  await page.goto(base+"/admin/strony");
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
  assert.deepEqual(errors,[]);
  console.log("OK: admin header override, independent unsaved fields, reload, CMS draft and visual appearance");
} catch (error) { console.error(errors,page.url(),(await page.locator("body").innerText()).slice(0,600)); throw error; } finally { await browser.close(); }
