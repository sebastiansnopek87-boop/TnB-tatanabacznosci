// Pure helpers for scripts/spa-auth-e2e.mjs. They decide whether an
// authenticated suite may run and how its outcome is reported, so that a
// missing secret can never be mistaken for a passed test.

export const SUITE_SECRETS = {
  user: ["TNB_E2E_USER_EMAIL", "TNB_E2E_USER_PASSWORD"],
  admin: ["TNB_E2E_ADMIN_EMAIL", "TNB_E2E_ADMIN_PASSWORD"],
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (value) => (typeof value === "string" ? value.trim() : "");
const normalizeEmail = (value) => clean(value).toLowerCase();

export function parseForbiddenEmails(raw) {
  return clean(raw)
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter(Boolean);
}

export function isTruthyFlag(raw) {
  return ["1", "true", "yes"].includes(clean(raw).toLowerCase());
}

// Returns the plan for both authenticated suites:
//   run           — both secrets present and acceptable
//   skip          — both secrets absent (reported as SKIP, or FAIL when required)
//   misconfigured — always a FAIL: half a pair, a malformed address, an account
//                   on the forbidden (production) list, or one account reused
//                   for both roles
export function planAuthSuites(env) {
  const forbidden = parseForbiddenEmails(env.TNB_E2E_FORBIDDEN_EMAILS);
  const plan = {};
  for (const [suite, [emailName, passwordName]] of Object.entries(SUITE_SECRETS)) {
    const email = clean(env[emailName]);
    const password = typeof env[passwordName] === "string" ? env[passwordName] : "";
    if (!email && !password) {
      plan[suite] = { mode: "skip", reason: "brak sekretów " + emailName + " i " + passwordName };
    } else if (!email || !password) {
      plan[suite] = { mode: "misconfigured", reason: "ustawiono tylko jeden z sekretów; brakuje " + (email ? passwordName : emailName) };
    } else if (!EMAIL_RE.test(email)) {
      plan[suite] = { mode: "misconfigured", reason: emailName + " nie jest poprawnym adresem e-mail" };
    } else if (forbidden.includes(normalizeEmail(email))) {
      plan[suite] = { mode: "misconfigured", reason: emailName + " wskazuje konto z listy TNB_E2E_FORBIDDEN_EMAILS (konto produkcyjne)" };
    } else {
      plan[suite] = { mode: "run", email, password };
    }
  }
  if (plan.user.mode === "run" && plan.admin.mode === "run" && normalizeEmail(plan.user.email) === normalizeEmail(plan.admin.email)) {
    const reason = "TNB_E2E_USER_EMAIL i TNB_E2E_ADMIN_EMAIL wskazują to samo konto; granica ról nie byłaby testowana";
    plan.user = { mode: "misconfigured", reason };
    plan.admin = { mode: "misconfigured", reason };
  }
  return plan;
}

// Turns a suite's plan and collected failures into PASS / FAIL / SKIP.
export function suiteResult(name, plan, failures, { requireAuth = false } = {}) {
  if (plan.mode === "misconfigured") return { name, status: "FAIL", details: ["błędna konfiguracja: " + plan.reason] };
  if (plan.mode === "skip") {
    if (requireAuth) return { name, status: "FAIL", details: ["wymagane przez TNB_E2E_REQUIRE_AUTH, ale " + plan.reason] };
    return { name, status: "SKIP", details: [plan.reason] };
  }
  return failures.length ? { name, status: "FAIL", details: [...failures] } : { name, status: "PASS", details: [] };
}

export function exitCode(results) {
  return results.some((result) => result.status === "FAIL") ? 1 : 0;
}

export function statusLine(results) {
  return "WYNIK E2E: " + results.map((result) => result.name + "=" + result.status).join(" ");
}

export function formatSummary(results) {
  const lines = ["### Authenticated React SPA E2E", "", "| Zestaw | Wynik | Szczegóły |", "| --- | --- | --- |"];
  for (const result of results) {
    const details = result.details.length ? result.details.join("<br>").replaceAll("|", "\\|") : "—";
    lines.push("| " + result.name + " | **" + result.status + "** | " + details + " |");
  }
  if (results.some((result) => result.status === "SKIP")) {
    lines.push("", "SKIP oznacza, że zestaw NIE został wykonany. Nie potwierdza logowania, sesji, ról ani tras chronionych.");
  }
  return lines.join("\n") + "\n";
}
