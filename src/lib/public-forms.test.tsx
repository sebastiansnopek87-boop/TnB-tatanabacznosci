import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Test doubles only: no request leaves the test and nothing is stored.
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: unknown }) => <a href={to}>{children as never}</a> }));
vi.mock("@/hooks/use-module-visibility", () => ({ useModuleVisibility: () => ({ visible: () => true }) }));
vi.mock("@/hooks/preview-viewer", () => ({ usePreview: () => null }));
vi.mock("@/hooks/use-brand-settings", () => ({ useBrand: () => null, brandSrc: () => "" }));
vi.mock("@/assets/logo-384.webp", () => ({ default: "logo.webp" }));

import { PrelaunchPage } from "@/components/tnb/PrelaunchPage";
import { QuoteNewsletter } from "@/components/tnb/QuoteNewsletter";
import { requestFreeMaterial } from "./api/library-delivery";
import { registerForMeeting } from "./api/meetings";
import { NEWSLETTER_CONSENT_TEXT, PRELAUNCH_CONSENT_TEXT } from "./api/newsletter";
import { readDetail } from "./content-read";
import { homeDefaultSections } from "./home-content";

beforeEach(() => invoke.mockReset());

const checkboxes = (html: string) => html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];

describe("newsletter forms", () => {
  const section = homeDefaultSections().find((s) => s.kind === "home_quote_newsletter")!;
  const forms = [
    ["home page", () => renderToStaticMarkup(<QuoteNewsletter s={section} />)],
    ["pre-launch page", () => renderToStaticMarkup(<PrelaunchPage message="" platformName="TNB" />)],
  ] as const;

  it.each(forms)("%s: one voluntary consent, unticked, with its wording, the privacy policy and a way to withdraw", (name, render) => {
    const html = render();
    const boxes = checkboxes(html);
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).not.toMatch(/\bchecked\b/);
    expect(html).toContain(name === "pre-launch page" ? PRELAUNCH_CONSENT_TEXT : NEWSLETTER_CONSENT_TEXT);
    if(name==="pre-launch page") expect(html).not.toContain(NEWSLETTER_CONSENT_TEXT);
    expect(html).toContain('href="/polityka-prywatnosci"');
    if (name==="home page") expect(html).toContain('href="/newsletter/wypisz"');
    else expect(html).toContain("Zgodę możesz wycofać linkiem w wiadomości");
    expect(html).not.toMatch(/role="status"/);
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("form answers", () => {
  const registration = { data: { meetingId: "m1", name: "Jan Kowalski", email: "jan@example.com", consent: true as const, website: "", elapsedMs: 4000 } };
  const material = { data: { slug: "material", firstName: "Jan", lastName: "Kowalski", email: "jan@example.com", consent: true as const, elapsedMs: 3000 } };

  it("accepts a meeting registration only with a token or a stated refusal", async () => {
    invoke.mockResolvedValueOnce({ data: { token: "abc", status: "pending" }, error: null });
    await expect(registerForMeeting(registration)).resolves.toMatchObject({ token: "abc" });
    invoke.mockResolvedValueOnce({ data: { error: "Zapisy na to spotkanie są zamknięte." }, error: null });
    await expect(registerForMeeting(registration)).resolves.toEqual({ error: "Zapisy na to spotkanie są zamknięte." });
    for (const data of [null, {}, { ok: true }, { token: "" }, { token: 5 }, "ok"]) {
      invoke.mockResolvedValueOnce({ data, error: null });
      await expect(registerForMeeting(registration)).rejects.toThrow("nieprawidłową odpowiedź");
    }
  });

  it("accepts a free-material request only in one of the two delivery modes", async () => {
    invoke.mockResolvedValueOnce({ data: { mode: "email" }, error: null });
    await expect(requestFreeMaterial(material)).resolves.toEqual({ mode: "email" });
    invoke.mockResolvedValueOnce({ data: { mode: "form_download", token: "t".repeat(32) }, error: null });
    await expect(requestFreeMaterial(material)).resolves.toEqual({ mode: "form_download", token: "t".repeat(32) });
    for (const data of [{}, { ok: true }, { mode: "form_download" }, { mode: "direct" }, "email"]) {
      invoke.mockResolvedValueOnce({ data, error: null });
      await expect(requestFreeMaterial(material)).rejects.toThrow("nieprawidłową odpowiedź");
    }
  });
});

describe("readDetail", () => {
  it("separates a record, a missing record and a failed read", () => {
    const row = { id: "1", slug: "a", title: "T" };
    expect(readDetail(row, "błąd")).toBe(row);
    expect(readDetail(null, "błąd")).toBeNull();
    for (const raw of [undefined, "", "x", 0, [], [row], {}, { id: "1", slug: "a" }, { id: 1, slug: "a", title: "T" }, { ...row, title: "" }, { message: "internal" }]) {
      expect(() => readDetail(raw, "błąd")).toThrow("błąd");
    }
  });
});
