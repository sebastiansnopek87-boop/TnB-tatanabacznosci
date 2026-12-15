import { appendFileSync } from "node:fs";
import { exitCode, formatSummary, isTruthyFlag, planAuthSuites, statusLine, suiteResult } from "./lib/e2e-auth-config.mjs";

const playwrightModule = process.env.PLAYWRIGHT_MODULE ?? "playwright";
const { chromium } = await import(playwrightModule);

const baseUrl = process.env.TNB_E2E_BASE_URL ?? "http://127.0.0.1:4173";
const requireAuth = isTruthyFlag(process.env.TNB_E2E_REQUIRE_AUTH);
const plan = planAuthSuites(process.env);

const publicRoutes = ["/", "/auth", "/artykuly", "/biblioteka", "/podcast", "/spotkania", "/spolecznosc"];
const adminRoutes = ["/admin/artykuly","/admin/asystent-ai","/admin/bezpieczenstwo","/admin/biblioteka","/admin/centrum-kontroli","/admin/dziennik","/admin/multimedia","/admin/platnosci","/admin/podcast","/admin/powiadomienia","/admin/rozmowy","/admin/spolecznosc","/admin/spotkania","/admin/standardy","/admin/strony","/admin/subskrybenci","/admin/szablony","/admin/ustawienia","/admin/ustawienia-email","/admin/uzytkownicy","/admin/wiadomosci","/admin/zamowienia","/admin/zdarzenia","/admin/zgloszenia-glos"];
const suiteFailures = { guest: [], user: [], admin: [] };
// Every helper records into the suite that is currently running.
let failures = suiteFailures.guest;
const browser = await chromium.launch({ headless: true });

function firstLine(error) {
  return String(error?.message ?? error).split("\n")[0];
}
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

  failures = suiteFailures.user;
  if (plan.user.mode === "run") try {
    const { email: userEmail, password: userPassword } = plan.user;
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
    // The session survives a full reload of a protected deep link.
    await user.reload({ waitUntil: "domcontentloaded" });
    await user.getByRole("heading", { name: "Ustawienia konta" }).waitFor({ timeout: 15000 }).catch(() => failures.push("user: sesja nie przetrwała odświeżenia /ustawienia-konta (jest " + user.url() + ")"));
    // Role boundary: an ordinary account must never see the admin panel.
    await user.goto(new URL("/admin", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await user.getByRole("heading", { name: "Brak dostępu" }).waitFor({ timeout: 15000 }).catch(() => failures.push("user: /admin nie pokazał „Brak dostępu” — konto testowe użytkownika ma uprawnienia administratora albo ochrona panelu nie działa"));
    if (await user.getByRole("navigation", { name: "Menu panelu" }).count()) failures.push("user: zwykłe konto widzi menu panelu administratora");
    await user.goto(new URL("/ustawienia-konta", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await user.getByRole("button", { name: "Wyloguj się", exact: true }).click();
    await user.waitForURL(url => url.pathname === "/", { timeout: 15000 });
    await user.goto(new URL("/moje-tnb", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await user.waitForURL(url => url.pathname === "/auth", { timeout: 15000 }).catch(() => {});
    if (new URL(user.url()).pathname !== "/auth") failures.push("user: po wylogowaniu /moje-tnb nie przekierowuje do /auth");
    await user.close();
  } catch (error) {
    failures.push("user: przerwano — " + firstLine(error));
  }

  failures = suiteFailures.admin;
  if (plan.admin.mode === "run") try {
    const { email: adminEmail, password: adminPassword } = plan.admin;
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
    await admin.goto(new URL("/admin", baseUrl).toString(), { waitUntil: "domcontentloaded" });
    await admin.waitForURL(url => url.pathname === "/auth", { timeout: 15000 }).catch(() => {});
    if (new URL(admin.url()).pathname !== "/auth") failures.push("admin: po wylogowaniu /admin nie przekierowuje do /auth");
    await admin.close();
  } catch (error) {
    failures.push("admin: przerwano — " + firstLine(error));
  }
} catch (error) {
  failures.push("przerwano — " + firstLine(error));
} finally {
  await browser.close();
}

const results = [
  suiteResult("guest", { mode: "run" }, suiteFailures.guest),
  suiteResult("user", plan.user, suiteFailures.user, { requireAuth }),
  suiteResult("admin", plan.admin, suiteFailures.admin, { requireAuth }),
];
for (const result of results) {
  const text = "auth E2E " + result.name + ": " + result.status + (result.details.length ? " — " + result.details.join("; ") : "");
  if (result.status === "FAIL") console.error("::error::" + text);
  else if (result.status === "SKIP") console.log("::warning::" + text + " (zestaw NIE został wykonany)");
  else console.log(text);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, formatSummary(results));
console.log(statusLine(results));
process.exit(exitCode(results));
