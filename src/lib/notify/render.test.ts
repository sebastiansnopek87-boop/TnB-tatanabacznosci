import { describe, expect, it } from "vitest";
import { render, maskSensitive, stripSensitive } from "./render";
import { EMAIL_LOGO, EMAIL_PRIVACY, newsletterOneClickUrl } from "../../../supabase/functions/_shared/email-layout";
import { DEFAULT_TEMPLATES, EVENTS, sampleVars } from "./registry";

describe("render", () => {
  it("substitutes variables and escapes HTML", () => {
    const r = render({ subject: "Hej {{imie}}", html: "<p>{{imie}}</p>", text: "{{imie}}" }, { imie: "<b>Jan</b>" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.subject).toBe("Hej <b>Jan</b>");
      expect(r.html).toContain("&lt;b&gt;Jan&lt;/b&gt;");
      expect(r.text).toContain("<b>Jan</b>");
      expect(r.text).toContain(EMAIL_PRIVACY);
    }
  });
  it("fails on missing variable instead of leaving a raw marker", () => {
    const r = render({ subject: "Zam {{numer_zamowienia}}", html: "<p>{{kwota}}</p>", text: "" }, { kwota: "10 zł" });
    expect(r).toEqual({ ok: false, missing: ["numer_zamowienia"] });
  });
  it("fails on unknown variable and on non-http link", () => {
    expect(render({ subject: "{{nieznana}}", html: "", text: "" }, { nieznana: "x" }).ok).toBe(false);
    expect(render({ subject: "", html: '<a href="{{link_do_logowania}}">x</a>', text: "" }, { link_do_logowania: "javascript:alert(1)" }).ok).toBe(false);
  });
  it("enforces required variables even if absent from text", () => {
    expect(render({ subject: "x", html: "", text: "" }, {}, ["imie"])).toEqual({ ok: false, missing: ["imie"] });
  });
  it("every default template renders with sample data", () => {
    for (const e of EVENTS) {
      const t = DEFAULT_TEMPLATES[e.key]!;
      const r = render(t, sampleVars(), t.required);
      expect(r.ok, e.key).toBe(true);
      if (r.ok) expect(r.html + r.text + r.subject).not.toMatch(/\{\{/);
    }
  });
  it("exposes activation and administrator approval as integrated events", () => {
    for (const key of ["account_welcome", "account_admin_new", "account_comments_approved"]) {
      expect(EVENTS.find((event) => event.key === key)?.integration).toBe("integrated");
    }
    expect(EVENTS.find((event) => event.key === "account_checkout_invite")?.integration).toBe("auth");
  });
  it("uses the active brand logo, readable button and privacy footer in HTML and text", () => {
    const t = DEFAULT_TEMPLATES["account_welcome"]!;
    const out = render(t, sampleVars(), t.required);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.html).toContain(EMAIL_LOGO);
      expect(out.html).toContain("Prywatność i kontakt");
      expect(out.html).toContain(EMAIL_PRIVACY);
      expect(out.html).toContain("background-color:#754021");
      expect(out.html).toContain('width="88" height="88"');
      expect(out.html).toContain("background-color:#1c1713");
      expect(out.text).toContain(EMAIL_PRIVACY);
      expect(out.text).not.toContain("<html");
    }
  });
  it("creates a one-click URL only for a valid newsletter unsubscribe token", () => {
    const token = "11111111-1111-4111-8111-111111111111";
    expect(newsletterOneClickUrl("https://tatanabacznosci.pl/newsletter/wypisz?token=" + token)).toContain("one_click=" + token);
    expect(newsletterOneClickUrl("https://evil.example/newsletter/wypisz?token=" + token)).toBeUndefined();
    expect(newsletterOneClickUrl("https://tatanabacznosci.pl/newsletter/wypisz?token=invalid")).toBeUndefined();
  });
  it("masks and strips sensitive links", () => {
    expect(maskSensitive({ link_do_potwierdzenia: "https://x/t?token=1" })["link_do_potwierdzenia"]).not.toContain("token");
    expect(stripSensitive({ link_do_spotkania: "https://x", imie: "Jan" })).toEqual({ imie: "Jan" });
  });
});
