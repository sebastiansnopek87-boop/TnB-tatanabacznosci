// Read-only test of the actual public React SPA. No accounts, forms or purchases.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const routes = [
  ["Artykuły", "/artykuly", /Artykuły/i],
  ["Biblioteka", "/biblioteka", /Biblioteka TNB/i],
  ["Głos TNB", "/podcast", /Głos TNB/i],
  ["Rozmowy", "/spolecznosc", /^Rozmowy TnB$/i],
  ["Spotkania", "/spotkania", /Spotkania TNB/i],
];
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1365, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    // The local build stress test intentionally exercises the open-site state, regardless
    // of the current production maintenance flag. Only the read response in this local
    // browser is overridden; no database or application settings are changed.
    const local = ["127.0.0.1","localhost"].includes(new URL(base).hostname);
    if (local) await page.route("**/rest/v1/platform_settings?*", async route => {
      const response=await route.fetch();
      if(!response.ok()) return route.fulfill({response});
      const data=await response.json();
      const open = value => ({...value,maintenance_enabled:false,notice_enabled:false});
      await route.fulfill({response,json:Array.isArray(data)?data.map(open):open(data)});
    });
    let documents = 0;
    let requests = 0;
    const errors = [];
    page.on("pageerror", e => errors.push(e.name));
    page.on("request", r => {
      if (r.isNavigationRequest() && r.resourceType() === "document" && r.frame() === page.mainFrame()) documents++;
      if (["xhr", "fetch"].includes(r.resourceType())) requests++;
    });
    const response = await page.goto(base, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (response?.status() !== 200) throw new Error("Home HTTP " + response?.status());
    const menu=page.getByRole("button",{name:"Menu",exact:true});
    const waitlist=page.getByRole("button",{name:"Powiadom mnie o premierze"});
    await menu.or(waitlist).first().waitFor({timeout:15000});
    if(!local && await waitlist.isVisible()) {
      if(await page.getByRole("textbox",{name:"Twoje imię"}).count()!==1 || await page.getByRole("textbox",{name:"Adres e-mail"}).count()!==1) throw new Error("Missing waitlist fields");
      await page.getByRole("main").getByRole("link",{name:"Polityka prywatności"}).waitFor();
      await page.getByRole("link",{name:"Logowanie"}).waitFor();
      if(errors.length) throw new Error("Prelaunch browser errors: "+errors.join(","));
      console.log(JSON.stringify({width,mode:"prelaunch",formVisible:true,jsErrors:errors.length}));
      await page.close();continue;
    }
    await menu.waitFor({ timeout: 15000 });
    const initialDocuments = documents;
    const cdp = await page.context().newCDPSession(page);
    const heap = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return (await cdp.send("Runtime.getHeapUsage")).usedSize;
    };
    const times = [];
    async function cycle() {
      for (const [name, path, heading] of routes) {
        const started = Date.now();
        await page.getByRole("button", { name: "Menu", exact: true }).click();
        await page.getByRole("navigation", { name: "Menu główne" }).getByRole("link", { name, exact: true }).click();
        await page.waitForURL(u => u.pathname.replace(/\/$/, "") === path, { timeout: 15000 });
        await page.getByRole("heading", { name: heading, level: 1 }).waitFor({ timeout: 15000 });
        await page.getByRole("dialog", { name: "Odkryj TNB" }).waitFor({ state: "hidden", timeout: 5000 });
        times.push(Date.now() - started);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 2) throw new Error(path + " horizontal overflow at " + width + "px: " + overflow);
      }
    }
    await cycle(); // warm up query and component caches
    const before = await heap();
    for (let i = 0; i < 3; i++) await cycle();
    const after = await heap();
    await page.goBack();
    await page.getByRole("heading", { name: /^Rozmowy TnB$/i, level: 1 }).waitFor({ timeout: 15000 });
    await page.getByRole("combobox",{name:"Temat rozmowy",exact:true}).waitFor({timeout:5000});
    await page.getByRole("button",{name:/Nowy wątek/i}).waitFor({timeout:5000});
    await page.goForward();
    await page.getByRole("heading", { name: /Spotkania TNB/i, level: 1 }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
    const beforeIdle = requests;
    await page.waitForTimeout(2500);
    const idle = requests - beforeIdle;
    if (documents !== initialDocuments) throw new Error("SPA navigation reloaded document " + (documents - initialDocuments) + " times");
    if (idle > 5) throw new Error("Unexpected repeated API requests during idle: " + idle);
    if (errors.length) throw new Error("Uncaught browser errors: " + errors.join(", "));
    // This bounded smoke test flags large retained heap growth. It is not a
    // proof that every module is free of smaller or long-running leaks.
    const delta = Math.round((after - before) / 1024 / 1024 * 10) / 10;
    if (delta > 32) throw new Error("Large retained JS heap growth: " + delta + " MiB");
    console.log(JSON.stringify({ width, navigations: times.length + 2, medianMs: times.sort((a,b) => a-b)[Math.floor(times.length / 2)], maxMs: Math.max(...times), documentReloads: documents - initialDocuments, idleRequests: idle, heapDeltaMiB: delta, jsErrors: errors.length }));
    await page.close();
  }
} finally {
  await browser.close();
}
