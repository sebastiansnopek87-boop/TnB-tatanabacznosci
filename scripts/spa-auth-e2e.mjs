const playwrightModule = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const { chromium } = await import(playwrightModule);

const baseUrl = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const userEmail = process.env.TNB_E2E_USER_EMAIL;
const userPassword = process.env.TNB_E2E_USER_PASSWORD;
const adminEmail = process.env.TNB_E2E_ADMIN_EMAIL;
const adminPassword = process.env.TNB_E2E_ADMIN_PASSWORD;

const publicRoutes = ["/", "/auth", "/artykuly", "/biblioteka", "/podcast", "/spotkania", "/spolecznosc"];
const adminRoutes = ["/admin/artykuly","/admin/asystent-ai","/admin/bezpieczenstwo","/admin/biblioteka","/admin/centrum-kontroli","/admin/dziennik","/admin/multimedia","/admin/platnosci","/admin/podcast","/admin/powiadomienia","/admin/rozmowy","/admin/spolecznosc","/admin/spotkania","/admin/standardy","/admin/strony","/admin/subskrybenci","/admin/szablony","/admin/ustawienia","/admin/ustawienia-email","/admin/uzytkownicy","/admin/wiadomosci","/admin/zamowienia","/admin/zdarzenia","/admin/zgloszenia-glos"];
const failures = [];
const browser = await chromium.launch({ headless: true });

async function trackPage(page, label) {
  page.on("pageerror", error => failures.push(label + " — JS: " + error.message));
}
async function assertRendered(page, route, label) {
  const response = await page.goto(new URL(route, baseUrl).toString(), { waitUntil: "domcontentloaded", timeout: 30000 });
  if (!response || response.status() !== 200) failures.push(label + " " + route + ": HTTP " + (response?.status() ?? "brak odpowiedzi"));
  try { await page.locator("#root > *").first().waitFor({ state: "attached", timeout: 10000 }); }
  catch { failures.push(label + " " + route + ": React nie wyrenderował #root"); }
}
async function login(page, email, password, admin = false) {
  await page.goto(new URL(admin ? "/auth?admin=1" : "/auth", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Zaloguj", exact: true }).click();
  await page.waitForURL(url => admin ? url.pathname.startsWith("/admin") : url.pathname === "/moje-tnb", { timeout: 30000 });
}
async function checkViewport(page, width, label) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(250);
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  if (dimensions.documentWidth > dimensions.viewportWidth + 2) {
    failures.push(label + " " + width + "px: poziome przepełnienie (" + dimensions.documentWidth + " > " + dimensions.viewportWidth + ")");
  }
}

try {
  // Guest: deep links survive direct navigation and refresh; protected pages redirect to auth.
  const guest = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await trackPage(guest, "guest");
  for (const route of publicRoutes) {
    await assertRendered(guest, route, "guest");
    await guest.reload({ waitUntil: "domcontentloaded" });
    await guest.locator("#root > *").first().waitFor({ state: "attached", timeout: 10000 }).catch(() => failures.push("guest " + route + ": React nie wyrenderował #root po refreshu"));
  }
  for (const route of ["/moje-tnb", "/admin"]) {
    await guest.goto(new URL(route, baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await guest.waitForURL(url => url.pathname === "/auth" || url.pathname.startsWith("/auth/"), { timeout: 15000 }).catch(() => {});
    if (new URL(guest.url()).pathname !== "/auth") failures.push("guest " + route + ": brak przekierowania do /auth (jest " + guest.url() + ")");
  }
  await checkViewport(guest, 1280, "guest");
  await checkViewport(guest, 390, "guest");
  await guest.close();

  if (!userEmail || !userPassword) {
    console.log("SKIP auth user E2E: brak sekretów TNB_E2E_USER_EMAIL i/lub TNB_E2E_USER_PASSWORD.");
  } else {
    const user = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await trackPage(user, "user");
    await login(user, userEmail, userPassword);
    if (!await user.getByRole("heading", { name: /Witaj/ }).count()) failures.push("user: nie znaleziono widoku Moje TNB");
    await checkViewport(user, 1280, "user");
    await checkViewport(user, 390, "user");
    await user.getByRole("link", { name: /Ustawienia konta/ }).click();
    await user.waitForURL(url => url.pathname === "/ustawienia-konta", { timeout: 15000 });
    if (!await user.getByRole("heading", { name: "Ustawienia konta" }).count()) failures.push("user: brak widoku ustawień konta");
    await checkViewport(user, 390, "user settings");
    await user.getByRole("button", { name: "Wyloguj się", exact: true }).click();
    await user.waitForURL(url => url.pathname === "/", { timeout: 15000 });
    await user.goto(new URL("/moje-tnb", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await user.waitForURL(url => url.pathname === "/auth", { timeout: 15000 }).catch(() => {});
    if (new URL(user.url()).pathname !== "/auth") failures.push("user: po wylogowaniu /moje-tnb nie przekierowuje do /auth");
    await user.close();
  }

  if (!adminEmail || !adminPassword) {
    console.log("SKIP auth admin E2E: brak sekretów TNB_E2E_ADMIN_EMAIL i/lub TNB_E2E_ADMIN_PASSWORD.");
  } else {
    const admin = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await trackPage(admin, "admin");
    await login(admin, adminEmail, adminPassword, true);
    await assertRendered(admin, "/admin", "admin");
    await checkViewport(admin, 1280, "admin");
    await checkViewport(admin, 390, "admin");
    for (const route of adminRoutes) {
      await assertRendered(admin, route, "admin");
      await checkViewport(admin, 1280, "admin " + route);
      await checkViewport(admin, 390, "admin " + route);
    }
    await admin.getByRole("button", { name: "Wyloguj", exact: true }).click();
    await admin.waitForURL(url => url.pathname === "/auth", { timeout: 15000 });
    await admin.close();
  }
} finally {
  await browser.close();
}

if (failures.length) {
  console.error("Authenticated SPA E2E failed:");
  for (const failure of failures) console.error(" - " + failure);
  process.exit(1);
}
console.log("OK: guest routes, protected redirects and available authenticated user/admin journeys passed in Chromium.");
