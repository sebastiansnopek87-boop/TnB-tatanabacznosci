import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRELAUNCH_CONSENT_TEXT, PRELAUNCH_CONSENT_VERSION, prelaunchSignupSchema } from "@/lib/api/prelaunch";

describe("prelaunch signup consent", () => {
  it("requires first name, valid email and explicit consent", () => {
    expect(prelaunchSignupSchema.safeParse({ first_name: "Anna", email: "anna@example.com", consent: true }).success).toBe(true);
    expect(prelaunchSignupSchema.safeParse({ first_name: "A", email: "anna@example.com", consent: true }).success).toBe(false);
    expect(prelaunchSignupSchema.safeParse({ first_name: "Anna", email: "invalid", consent: true }).success).toBe(false);
    expect(prelaunchSignupSchema.safeParse({ first_name: "Anna", email: "anna@example.com", consent: false }).success).toBe(false);
  });

  it("uses a separate one-time launch consent, not newsletter consent", () => {
    expect(PRELAUNCH_CONSENT_VERSION).toBe("2026-11-22");
    expect(PRELAUNCH_CONSENT_TEXT).toContain("jednorazowej informacji");
    expect(PRELAUNCH_CONSENT_TEXT).toContain("Zapis nie oznacza subskrypcji newslettera");
    const edgeSource = readFileSync("supabase/functions/tnb-newsletter/index.ts", "utf8");
    expect(edgeSource).toContain(PRELAUNCH_CONSENT_TEXT);
    expect(edgeSource).toContain(`const PRELAUNCH_CONSENT_VERSION = "${PRELAUNCH_CONSENT_VERSION}"`);
    expect(edgeSource).toContain('Deno.env.get("PRELAUNCH_SIGNUPS_ENABLED") !== "true"');
    expect(edgeSource).toContain("Zapisy przedpremierowe są chwilowo wyłączone.");
  });

  it("routes every prelaunch action through the shared Edge Function handler", () => {
    const edgeSource = readFileSync("supabase/functions/tnb-newsletter/index.ts", "utf8");
    expect(edgeSource.match(/const actionSchema =/g)).toHaveLength(1);
    expect(edgeSource).toContain('case "prelaunchSignup":');
    expect(edgeSource).toContain('case "prelaunchUnsubscribe":');
    expect(edgeSource).toContain('case "adminListPrelaunch":');
    expect(edgeSource).toContain("await prelaunchSignup(db, req, parsed.data.data)");
    expect(edgeSource).toContain("await adminListPrelaunch(db, req, parsed.data.data)");
  });
});
