const playwrightModule = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const { chromium } = await import(playwrightModule);

const baseUrl = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const routes = [
  "/", "/auth", "/reset-password", "/artykuly", "/artykuly/przykladowy",
  "/biblioteka", "/biblioteka/przykladowy", "/podcast", "/podcast/przykladowy",
  "/spotkania", "/spotkania/przykladowe", "/spolecznosc",
  "/newsletter/wypisz", "/newsletter/potwierdz",
];

const browser = await chromium.launch({ headless: true });
const failures = [];
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  page.on("pageerror", (error) => failures.push("Uncaught browser error: " + error.message));
  for (const route of routes) {
    const response = await page.goto(new URL(route, baseUrl).toString(), {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    if (!response || response.status() !== 200) {
      failures.push(route + ": expected HTTP 200, got " + (response?.status() ?? "no response"));
      continue;
    }
    try {
      await page.locator("#root > *").first().waitFor({ state: "attached", timeout: 10000 });
    } catch {
      failures.push(route + ": React did not render content into #root");
    }
    await page.waitForTimeout(300);
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error("Browser SPA smoke test failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exit(1);
}
console.log("OK: " + routes.length + " public/deep routes rendered in Chromium without uncaught browser errors.");

// Regression for real playback across navigation, using mock audio only.
await import("./spa-podcast-playback.mjs");

if (process.env.TNB_CHECK_ORIGINALS === "1" || process.env.GITHUB_HEAD_REF === "feature/glos-tnb-global-player-2026-12-26") {
  await import("./spa-podcast-originals.mjs");
}

if (baseUrl === "http://127.0.0.1:4173") await import("./spa-admin-edits.mjs");
