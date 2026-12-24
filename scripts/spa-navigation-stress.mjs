// Read-only test of the actual public React SPA. No accounts, forms or purchases.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const routes = [
  ["Artykuły", "/artykuly", /Artykuły/i],
  ["Biblioteka", "/biblioteka", /Biblioteka TNB/i],
  ["Głos TNB", "/podcast", /Głos TNB/i],
  ["Rozmowy", "/spolecznosc", /Przy wspólnym ognisku/i],
  ["Spotkania", "/spotkania", /Spotkania TNB/i],
];
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1365, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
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
    await page.getByRole("button", { name: "Menu", exact: true }).waitFor({ timeout: 15000 });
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
    await page.getByRole("heading", { name: /Przy wspólnym ognisku/i, level: 1 }).waitFor({ timeout: 15000 });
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
