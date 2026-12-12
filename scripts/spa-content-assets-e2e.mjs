import { readFile } from "node:fs/promises";
const { chromium } = process.env.PLAYWRIGHT_MODULE
  ? await import(process.env.PLAYWRIGHT_MODULE)
  : await import("playwright");

const baseUrl = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const routeTree = await readFile("src/routeTree.gen.ts", "utf8");
const routeStart = routeTree.indexOf("export interface FileRoutesByFullPath {");
const routeSection = routeStart < 0 ? "" : routeTree.slice(routeStart).split(String.fromCharCode(10) + "}")[0];
const routePaths = routeSection.split(String.fromCharCode(10)).map((line) => line.trim())
  .filter((line) => line.startsWith("'") && line.includes("':"))
  .map((line) => line.slice(1, line.indexOf("':")));
const publicRoutes = [...new Set(routePaths)].filter((route) =>
  !route.startsWith("/admin") && !route.startsWith("/moje-tnb")
  && !route.startsWith("/ustawienia-konta") && !route.startsWith("/api/")
  && !route.includes("$")
).map((route) => route.endsWith("/") && route !== "/" ? route.slice(0, -1) : route);
const routePatterns = routePaths.filter((route) => !route.startsWith("/api/")).map((route) => {
  const parts = route.split("/").filter(Boolean);
  return (pathname) => {
    const actual = pathname.split("/").filter(Boolean);
    return actual.length === parts.length && parts.every((part, index) => part.startsWith("$") || part === actual[index]);
  };
});
const failures = [];
const discoveredDynamic = new Set();
const assetFailures = new Set(["image", "font", "stylesheet", "script"]);
const browser = await chromium.launch({ headless: true });

function record(label, message) { failures.push(label + ": " + message); }
function isInternalRoute(href) {
  try {
    const url = new URL(href, baseUrl);
    if (url.origin !== new URL(baseUrl).origin) return true;
    return routePatterns.some((matches) => matches(url.pathname));
  } catch { return false; }
}

async function auditPage(page, route, viewportLabel) {
  const label = viewportLabel + " " + route;
  const pageErrors = [];
  const assetErrors = [];
  const imageHttpErrors = new Map();
  const imageRequestFailures = new Map();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push("console: " + message.text());
  });
  page.on("response", (response) => {
    const request = response.request();
    if (request.resourceType() === "image" && response.status() >= 400) {
      imageHttpErrors.set(response.url(), response.status());
    } else if (assetFailures.has(request.resourceType()) && response.status() >= 400) {
      assetErrors.push(request.resourceType() + " HTTP " + response.status() + " " + response.url());
    }
  });
  page.on("requestfailed", (request) => {
    if (request.resourceType() === "image") imageRequestFailures.set(request.url(), request.failure()?.errorText ?? "request failed");
    else if (assetFailures.has(request.resourceType())) assetErrors.push(request.resourceType() + " failed " + request.url());
  });
  const response = await page.goto(new URL(route, baseUrl).toString(), { waitUntil: "domcontentloaded", timeout: 45000 }).catch((error) => {
    record(label, "nawigacja nie powiodła się: " + error.message); return null;
  });
  if (!response || response.status() !== 200) record(label, "oczekiwano HTTP 200, otrzymano " + (response?.status() ?? "brak odpowiedzi"));
  await page.locator("#root > *").first().waitFor({ state: "attached", timeout: 15000 }).catch(() => record(label, "React nie wyrenderował treści #root"));
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => {
    const text = document.body?.innerText?.trim() ?? "";
    const images = [...document.images].map((image) => ({ src: image.currentSrc || image.src, loaded: image.complete && image.naturalWidth > 0 }));
    const backgrounds = [...new Set([...document.querySelectorAll("*")].flatMap((element) => {
      const value = getComputedStyle(element).backgroundImage;
      if (!value || value === "none") return [];
      return value.split("url(").slice(1).map((part) => {
        const raw = part.slice(0, part.indexOf(")")).trim();
        return raw.startsWith("'") || raw.startsWith('"') ? raw.slice(1, -1) : raw;
      }).filter((url) => url.startsWith("http://") || url.startsWith("https://"));
    }))];
    const main = document.querySelector("main");
    return { text, h1: !!document.querySelector("h1"), mainText: main?.innerText?.trim() ?? "", images, backgrounds };
  });
  if (!state.h1 && state.mainText.length < 40) record(label, "pusta treść: brak h1 i sensownej treści main");
  const lowerText = state.text.toLowerCase();
  if (lowerText.includes("not found") || lowerText.includes("nie znaleziono strony")
    || lowerText.includes("nie udało się wczytać strony") || lowerText.includes("application error")
    || lowerText.includes("internal server error")) record(label, "widoczny tekst strony błędu / Not found");
  for (const [url, status] of imageHttpErrors) record(label, "OBRAZ HTTP " + status + ": " + url);
  for (const [url, reason] of imageRequestFailures) record(label, "OBRAZ REQUEST FAILED (" + reason + "): " + url);
  for (const image of state.images) {
    if (!image.loaded) record(label, "OBRAZ RENDER FAILED (naturalWidth=0): " + image.src);
    else if (!imageHttpErrors.has(image.src)) {
      // Successful rendering is reported independently from the HTTP status listener.
      // Cross-origin image rendering may succeed even when response metadata is unavailable.
    }
  }
  const backgroundResults = await Promise.all(state.backgrounds.map(async (background) => {
    const loaded = await page.evaluate((url) => new Promise((resolve) => {
      const image = new Image();
      const timeout = setTimeout(() => resolve(false), 8000);
      image.onload = () => { clearTimeout(timeout); resolve(image.naturalWidth > 0); };
      image.onerror = () => { clearTimeout(timeout); resolve(false); };
      image.src = url;
    }), background);
    return { background, loaded };
  }));
  for (const result of backgroundResults) if (!result.loaded) record(label, "obraz tła nie załadował się: " + result.background);
  for (const error of assetErrors) record(label, error);
  for (const error of pageErrors) record(label, "błąd przeglądarki: " + error);
}

try {
  if (!publicRoutes.length) throw new Error("Nie znaleziono publicznych tras w src/routeTree.gen.ts");
  for (const route of publicRoutes) {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await auditPage(page, route, width + "px");
      await page.close();
    }
  }

  // Resolve parameterized public routes only from real links rendered by public listing pages.
  const dynamicRoutes = routePaths.filter((route) => route.includes("$") && !route.startsWith("/api/") && !route.startsWith("/admin"));
  for (const listing of ["/artykuly", "/biblioteka", "/podcast", "/spotkania", "/spolecznosc"]) {
    const listingPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await listingPage.goto(new URL(listing, baseUrl).toString(), { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
    await listingPage.locator("#root > *").first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
    const hrefs = await listingPage.locator('a[href^="/"]').evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    for (const href of hrefs) {
      const pathname = new URL(href, baseUrl).pathname;
      if (dynamicRoutes.some((template) => {
        const parts = template.split("/").filter(Boolean);
        const actual = pathname.split("/").filter(Boolean);
        return parts.length === actual.length && parts.every((part, index) => part.startsWith("$") || part === actual[index]);
      })) discoveredDynamic.add(pathname);
    }
    await listingPage.close();
  }
  for (const route of discoveredDynamic) {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await auditPage(page, route, width + "px");
      await page.close();
    }
  }
  const undiscoveredDynamic = dynamicRoutes.filter((template) => {
    const parts = template.split("/").filter(Boolean);
    return ![...discoveredDynamic].some((pathname) => {
      const actual = pathname.split("/").filter(Boolean);
      return parts.length === actual.length && parts.every((part, index) => part.startsWith("$") || part === actual[index]);
    });
  });
  if (undiscoveredDynamic.length) console.log("DYNAMIC ROUTES WITHOUT PUBLIC FIXTURES: " + undiscoveredDynamic.join(", "));

  const navPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await navPage.goto(new URL("/artykuly", baseUrl).toString(), { waitUntil: "domcontentloaded", timeout: 45000 });
  await navPage.locator("#root > *").first().waitFor({ state: "attached", timeout: 15000 });
  const menuButton = navPage.getByRole("button", { name: "Menu", exact: true });
  await menuButton.waitFor({ state: "visible", timeout: 15000 });
  await menuButton.click();
  const menuLinks = await navPage.locator('nav[aria-label="Menu główne"] a[href]').evaluateAll((links) => links.map((link) => ({ label: link.textContent?.trim() ?? "", href: link.getAttribute("href") ?? "" })));
  for (const link of menuLinks) if (!isInternalRoute(link.href)) record("menu", "link bez trasy: " + link.label + " -> " + link.href);
  await navPage.getByRole("button", { name: "Zamknij menu" }).click();
  const footerLinks = await navPage.locator('footer a[href^="/"]').evaluateAll((links) => links.map((link) => ({ label: link.textContent?.trim() ?? "", href: link.getAttribute("href") ?? "" })));
  for (const link of footerLinks) if (!isInternalRoute(link.href)) record("stopka", "link bez trasy: " + link.label + " -> " + link.href);
  await navPage.close();
} finally {
  await browser.close();
}

if (failures.length) {
  console.error("Public content/assets Playwright audit failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exit(1);
}
console.log("OK: " + publicRoutes.length + " public static routes and " + discoveredDynamic.size + " discovered dynamic routes passed at desktop 1280px and mobile 390px; menu/footer route targets, images, fonts, CSS, JS and browser errors checked.");
