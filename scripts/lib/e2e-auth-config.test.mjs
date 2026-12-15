import { describe, expect, it } from "vitest";
import { exitCode, formatSummary, isTruthyFlag, planAuthSuites, statusLine, suiteResult } from "./e2e-auth-config.mjs";

const full = {
  TNB_E2E_USER_EMAIL: "e2e-user@example.test",
  TNB_E2E_USER_PASSWORD: "u",
  TNB_E2E_ADMIN_EMAIL: "e2e-admin@example.test",
  TNB_E2E_ADMIN_PASSWORD: "a",
};

describe("planAuthSuites", () => {
  it("skips both suites when all four secrets are empty (CI #1142)", () => {
    const plan = planAuthSuites({ TNB_E2E_USER_EMAIL: "", TNB_E2E_USER_PASSWORD: "", TNB_E2E_ADMIN_EMAIL: "", TNB_E2E_ADMIN_PASSWORD: "" });
    expect(plan.user.mode).toBe("skip");
    expect(plan.admin.mode).toBe("skip");
  });

  it("runs both suites with two distinct complete accounts", () => {
    const plan = planAuthSuites(full);
    expect(plan.user).toEqual({ mode: "run", email: "e2e-user@example.test", password: "u" });
    expect(plan.admin.mode).toBe("run");
  });

  it("treats half a secret pair as misconfiguration, not a skip", () => {
    const plan = planAuthSuites({ ...full, TNB_E2E_ADMIN_PASSWORD: "" });
    expect(plan.admin.mode).toBe("misconfigured");
    expect(plan.admin.reason).toContain("TNB_E2E_ADMIN_PASSWORD");
    expect(plan.user.mode).toBe("run");
  });

  it("rejects a malformed e-mail", () => {
    expect(planAuthSuites({ ...full, TNB_E2E_USER_EMAIL: "not-an-email" }).user.mode).toBe("misconfigured");
  });

  it("refuses accounts on the forbidden production list, case-insensitively", () => {
    const plan = planAuthSuites({ ...full, TNB_E2E_FORBIDDEN_EMAILS: "owner@example.test, E2E-Admin@Example.test" });
    expect(plan.admin.mode).toBe("misconfigured");
    expect(plan.admin.reason).toContain("TNB_E2E_FORBIDDEN_EMAILS");
    expect(plan.user.mode).toBe("run");
  });

  it("refuses one account reused for both roles", () => {
    const plan = planAuthSuites({ ...full, TNB_E2E_ADMIN_EMAIL: "E2E-User@example.test" });
    expect(plan.user.mode).toBe("misconfigured");
    expect(plan.admin.mode).toBe("misconfigured");
  });
});

describe("suiteResult and reporting", () => {
  const skip = { mode: "skip", reason: "brak sekretów" };

  it("reports SKIP, never PASS, for a suite without secrets", () => {
    expect(suiteResult("user", skip, []).status).toBe("SKIP");
  });

  it("turns a skip into FAIL when authenticated E2E is required", () => {
    expect(suiteResult("user", skip, [], { requireAuth: true }).status).toBe("FAIL");
  });

  it("always fails a misconfigured suite", () => {
    expect(suiteResult("admin", { mode: "misconfigured", reason: "x" }, []).status).toBe("FAIL");
  });

  it("passes only an executed suite without failures", () => {
    const run = { mode: "run", email: "a@b.cd", password: "p" };
    expect(suiteResult("user", run, []).status).toBe("PASS");
    expect(suiteResult("user", run, ["boom"])).toEqual({ name: "user", status: "FAIL", details: ["boom"] });
  });

  it("exits non-zero only when a suite failed and names every status", () => {
    const results = [
      { name: "guest", status: "PASS", details: [] },
      { name: "user", status: "SKIP", details: ["brak sekretów"] },
      { name: "admin", status: "SKIP", details: ["brak sekretów"] },
    ];
    expect(exitCode(results)).toBe(0);
    expect(statusLine(results)).toBe("WYNIK E2E: guest=PASS user=SKIP admin=SKIP");
    const summary = formatSummary(results);
    expect(summary).toContain("| user | **SKIP** |");
    expect(summary).toContain("NIE został wykonany");
    expect(exitCode([...results, { name: "x", status: "FAIL", details: [] }])).toBe(1);
  });

  it("never prints a password in the summary", () => {
    const plan = planAuthSuites({ ...full, TNB_E2E_USER_PASSWORD: "s3cret-value" });
    const summary = formatSummary([suiteResult("user", plan.user, [])]) + JSON.stringify(suiteResult("user", plan.user, ["x"]));
    expect(summary).not.toContain("s3cret-value");
  });

  it("parses the require flag", () => {
    expect(isTruthyFlag("1")).toBe(true);
    expect(isTruthyFlag("TRUE")).toBe(true);
    expect(isTruthyFlag("")).toBe(false);
    expect(isTruthyFlag(undefined)).toBe(false);
  });
});
