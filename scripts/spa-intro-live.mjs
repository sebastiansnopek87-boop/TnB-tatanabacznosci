// Public homepage only. Never log the full settings, cookies or visitor details.
import assert from "node:assert/strict";
const {webkit,chromium,devices} = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.TNB_E2E_BASE_URL;
assert.ok(base);
const failures=[];
for (const profile of ["iPhone 13","Desktop Safari","Pixel 5","Desktop Edge"]) {
  const device = devices[profile];
  const browser = await (device.defaultBrowserType==="webkit"?webkit:chromium).launch();
  try {
    const page = await browser.newPage({...device,reducedMotion:"no-preference"});
    const url = profile==="iPhone 13" ? base.replace("://www.","://") : base;
    const [response] = await Promise.all([
      page.waitForResponse(r=>r.url().includes("/rest/v1/platform_settings?") && r.request().method()==="GET",{timeout:20000}),
      page.goto(url,{waitUntil:"domcontentloaded"}),
    ]);
    assert.ok(response.ok(),"settings HTTP "+response.status());
    const data=await response.json();
    const config=(Array.isArray(data)?data[0]:data)?.entry_intro;
    if (!["both","load"].includes(config?.mode) || config.kind==="video") {
      console.log(profile,"automatic homepage logo not configured");
      continue;
    }
    const motion=await page.waitForFunction(()=>{
      const logo=document.querySelector("dialog.tnb-intro[open] .ti-mark");
      return logo && Number(getComputedStyle(logo).opacity)>.08 && getComputedStyle(logo).transform;
    },null,{timeout:8000,polling:50});
    await page.waitForFunction(initial=>{
      const logo=document.querySelector("dialog.tnb-intro[open] .ti-mark");
      if(!logo || !logo.querySelector("img")?.naturalWidth) return false;
      const r=logo.getBoundingClientRect();
      return getComputedStyle(logo).transform!==initial && r.width>80 && r.height>80 && Number(getComputedStyle(logo).opacity)>.45 &&
        getComputedStyle(logo).animationName!=="none" && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("dialog.tnb-intro")!=null;
    },await motion.jsonValue(),{timeout:8000,polling:50});
    console.log("PUBLIC logo visible and animating",profile,url);
    await page.locator("dialog.tnb-intro").waitFor({state:"detached",timeout:7500});
  } catch(e) { failures.push(profile);console.error(profile,e.message.slice(0,160)); } finally { await browser.close(); }
}
assert.deepEqual(failures,[]);
