import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));

import {
  confirmNewsletter, NEWSLETTER_CONSENT_TEXT, NEWSLETTER_CONSENT_VERSION,
  newsletterSchema, subscribeErrorText, subscribeNewsletter, unsubscribeNewsletter,
} from "./api/newsletter";

// Braces matter: a returned mock would be called by Vitest as a cleanup function.
beforeEach(() => {
  invoke.mockReset().mockImplementation(async (_name: string, options: { body: { action: string } }) => ({
    data: options.body.action === "subscribe" ? { status: "subscribed" } : { ok: true }, error: null,
  }));
});

describe("newsletter SPA contract", () => {
  it("has no TanStack Start newsletter handler left in the application source", () => {
    expect(existsSync(new URL("./newsletter.functions.ts", import.meta.url))).toBe(false);
  });

  it("keeps consent validation and routes subscribe, unsubscribe and confirmation actions", async () => {
    expect(newsletterSchema.safeParse({ email: "bad", consent: true }).success).toBe(false);
    expect(newsletterSchema.safeParse({ email: "a@example.com", consent: false }).success).toBe(false);
    expect(newsletterSchema.parse({ email: "  USER@EXAMPLE.COM ", consent: true })).toEqual({ email: "user@example.com", consent: true });
    const token = "00000000-0000-4000-8000-000000000002";
    await Promise.all([
      subscribeNewsletter({ data: { email: "user@example.com", consent: true, source: "prelaunch", website: "", elapsedMs: 2000 } }),
      unsubscribeNewsletter({ data: { token } }),
      confirmNewsletter({ data: { token } }),
    ]);
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(invoke).toHaveBeenCalledWith("tnb-newsletter", {
      body: { action: "subscribe", data: { email: "user@example.com", consent: true, source: "prelaunch", website: "", elapsedMs: 2000 } },
    });
    expect(invoke).toHaveBeenCalledWith("tnb-newsletter", { body: { action: "unsubscribe", data: { token } } });
    expect(invoke).toHaveBeenCalledWith("tnb-newsletter", { body: { action: "confirm", data: { token } } });
  });

  it("propagates Edge errors and rejects empty responses", async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: { message: "Edge failed", context: new Response(JSON.stringify({ message: "Zbyt wiele prób." }), { status: 429 }) },
    });
    await expect(subscribeNewsletter({ data: { email: "user@example.com", consent: true, elapsedMs: 2000 } }))
      .rejects.toThrow("Zbyt wiele prób.");
    invoke.mockResolvedValueOnce({ data: null, error: null });
    await expect(confirmNewsletter({ data: { token: "00000000-0000-4000-8000-000000000002" } }))
      .rejects.toThrow("pustą odpowiedź");
  });

  it("reports a subscription only for a status the backend returned", async () => {
    const input = { data: { email: "user@example.com", consent: true, elapsedMs: 2000 } };
    for (const status of ["subscribed", "already", "resubscribed", "pending"]) {
      invoke.mockResolvedValueOnce({ data: { status }, error: null });
      await expect(subscribeNewsletter(input)).resolves.toEqual({ status });
    }
    for (const data of [{}, { ok: true }, { status: "queued" }, { status: null }, "subscribed", []]) {
      invoke.mockResolvedValueOnce({ data, error: null });
      await expect(subscribeNewsletter(input)).rejects.toThrow("nieprawidłową odpowiedź");
    }
  });

  it("reports an unsubscribe or a confirmation only when the backend answered ok", async () => {
    const token = "00000000-0000-4000-8000-000000000002";
    for (const data of [{}, { ok: false }, { ok: "true" }, { message: "Odrzucono." }, "ok"]) {
      invoke.mockResolvedValueOnce({ data, error: null });
      await expect(unsubscribeNewsletter({ data: { token } })).rejects.toThrow("nieprawidłową odpowiedź");
      invoke.mockResolvedValueOnce({ data, error: null });
      await expect(confirmNewsletter({ data: { token } })).rejects.toThrow("nieprawidłową odpowiedź");
    }
    await expect(unsubscribeNewsletter({ data: { email: "user@example.com", website: "" } })).resolves.toEqual({ ok: true });
  });

  it("requires the consent to be given explicitly", () => {
    const base = { email: "user@example.com" };
    expect(newsletterSchema.safeParse(base).success).toBe(false);
    for (const consent of [false, "true", 1, null]) expect(newsletterSchema.safeParse({ ...base, consent }).success).toBe(false);
    expect(newsletterSchema.safeParse({ ...base, consent: true }).success).toBe(true);
    expect(newsletterSchema.safeParse({ ...base, consent: true, first_name: "x".repeat(101) }).success).toBe(false);
    expect(newsletterSchema.safeParse({ email: "a".repeat(250) + "@example.com", consent: true }).success).toBe(false);
  });

  it("explains refusals the visitor can act on and never echoes other backend errors", () => {
    const fallback = "Nie udało się zapisać adresu.";
    expect(subscribeErrorText(new Error("Zbyt wiele prób. Spróbuj ponownie później."), fallback)).toContain("Zbyt wiele prób");
    expect(subscribeErrorText(new Error("Zapis odrzucony przez filtr antyspamowy."), fallback)).toContain("zbyt szybko");
    expect(subscribeErrorText(new Error("Potwierdzanie zapisu wymaga aktywnej i skonfigurowanej wysyłki SMTP."), fallback)).toContain("Zapis nie został przyjęty");
    expect(subscribeErrorText(new Error("Nie udało się wysłać wiadomości potwierdzającej. Spróbuj ponownie później."), fallback)).toContain("Zapis nie został przyjęty");
    expect(subscribeErrorText(new Error("duplicate key value violates unique constraint"), fallback)).toBe(fallback);
    expect(subscribeErrorText("x", fallback)).toBe(fallback);
  });

  it("keeps consent version, anti-spam, rate limit, confirmation and unsubscribe rules in Edge", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-newsletter/index.ts", import.meta.url), "utf8");
    expect(edge).toContain(NEWSLETTER_CONSENT_VERSION);
    expect(edge).toContain(NEWSLETTER_CONSENT_TEXT);
    for (const action of ["subscribe", "unsubscribe", "confirm"]) {
      expect(edge).toContain('z.literal("' + action + '")');
      if (action !== "unsubscribe") expect(edge).toContain('parsed.data.action === "' + action + '"');
    }
    expect(edge).toContain("data.elapsedMs < 1500");
    expect(edge).toContain("data.website");
    expect(edge).toContain("count ?? 0) >= 5");
    expect(edge).toContain("newsletter_double_opt_in");
    expect(edge).toContain('eq("status", "pending")');
    expect(edge).toContain('eq("unsubscribe_token", data.token)');
    expect(edge).toContain("SHA-256");
  });
});
