import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageSections } from "@/components/pages/PageView";
import { legalDigest } from "./legal-approval";
import { hasLegalContent } from "./legal-pages";
import { isContentSlug, linkTarget, newSection, normalizePublicPage, normalizeSections, publicButtons, type PageSection } from "./pages";

// Test fixtures only: shapes as stored in site_pages.sections / articles.sections.
const stored = {
  id: "abc123", kind: "text", eyebrow: "Wstęp", layout: "right", display: "full", decorative: false, heading: "Nagłówek", body: "Akapit pierwszy.\n\nAkapit drugi.",
  image: null, imageAlt: "", caption: "", quoteAuthor: "", buttons: [{ label: "Dołącz", href: "/auth?tryb=rejestracja" }], items: [], hidden: false, optional: false,
};
const values = { ...stored, id: "val1", kind: "values", buttons: [], items: [{ title: "Odwaga", body: "Opis wartości" }, { title: "Wierność", body: "Drugi opis" }] };

describe("normalizeSections", () => {
  it("returns well-formed stored sections unchanged", () => {
    expect(normalizeSections([stored, values])).toEqual([stored, values]);
  });

  it("does not change the legal digest of a well-formed document", async () => {
    const page = { slug: "regulamin", title: "Regulamin", intro: "", seo_title: "", seo_description: "" };
    const plain = await legalDigest({ ...page, sections: [stored, values] as PageSection[] });
    const again = await legalDigest({ ...page, sections: normalizeSections(normalizeSections([stored, values])) });
    expect(again).toBe(plain);
    // Recorded from the renderer before hardening: an approved document must keep its digest.
    expect(plain).toBe("e01bf23272560ba2af01532f6cb073e4b543b91a528e0167fa2948d2b32c5fbb");
  });

  it("fills fields missing from older rows", () => {
    const [s] = normalizeSections([{ id: "old1", kind: "quote", body: "Cytat" }]);
    expect(s).toMatchObject({ id: "old1", kind: "quote", body: "Cytat", heading: "", eyebrow: "", layout: "right", display: "full", decorative: false, image: null, buttons: [], items: [], hidden: false });
  });

  it("repairs wrong types instead of passing them to the renderer", () => {
    const [s] = normalizeSections([{
      id: 7, kind: "columns", heading: null, body: 42, eyebrow: { a: 1 }, layout: "center", display: "huge", decorative: "yes", image: "", imageAlt: null,
      items: [null, "tekst", { title: "Tak", body: null, href: 5 }, { title: 3 }], buttons: "brak", settings: ["x"], textFormats: "bold",
    }]);
    expect(s).toMatchObject({ id: "auto0", kind: "columns", heading: "", body: "", eyebrow: "", layout: "right", display: "full", decorative: false, image: null, imageAlt: "", buttons: [] });
    expect(s!.items).toEqual([{ title: "Tak", body: "" }, { title: "", body: "" }]);
    expect(s).not.toHaveProperty("settings");
    expect(s).not.toHaveProperty("textFormats");
  });

  it("drops entries that are not sections and treats an unknown kind as text", () => {
    const out = normalizeSections([null, "hero", 3, ["x"], { id: "u1", kind: "carousel", body: "Treść" }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "u1", kind: "text", body: "Treść" });
    expect(normalizeSections(null)).toEqual([]);
    expect(normalizeSections({ sections: [] })).toEqual([]);
  });

  it("gives every section a unique, stable id", () => {
    const raw = [{ id: "same", kind: "text" }, { id: "same", kind: "text" }, { kind: "text" }, { id: "", kind: "text" }];
    const ids = normalizeSections(raw).map((s) => s.id);
    expect(new Set(ids).size).toBe(4);
    expect(normalizeSections(raw).map((s) => s.id)).toEqual(ids);
  });

  it("keeps a section hidden when the flag is not a clean boolean", () => {
    expect(normalizeSections([{ id: "h1", kind: "text", hidden: "true" }])[0]!.hidden).toBe(true);
    expect(normalizeSections([{ id: "h2", kind: "text", hidden: 0 }])[0]!.hidden).toBe(false);
  });

  it("keeps only text values in home settings", () => {
    const [s] = normalizeSections([{ id: "home1", kind: "home_hero", settings: { title: "Tytuł", count: 3, nested: {} } }]);
    expect(s!.settings).toEqual({ title: "Tytuł" });
  });

  it("lets the legal content check survive damaged rows", () => {
    expect(hasLegalContent([{ kind: "text", body: null, items: [{ body: 5 }] }])).toBe(false);
    expect(hasLegalContent([{ kind: "text", body: "§1 Postanowienia" }])).toBe(true);
  });
});

describe("addresses stored in the CMS", () => {
  it("classifies how an address is opened", () => {
    expect(linkTarget("/spolecznosc")).toEqual({ kind: "internal", plain: true });
    expect(linkTarget("/auth?tryb=rejestracja")).toEqual({ kind: "internal", plain: false });
    expect(linkTarget("/o-tnb#misja")).toEqual({ kind: "internal", plain: false });
    expect(linkTarget("https://youtube.com/@tnb")).toEqual({ kind: "external", newTab: true });
    expect(linkTarget("mailto:kontakt@example.test")).toEqual({ kind: "external", newTab: false });
  });

  it("refuses everything else", () => {
    for (const href of ["", "javascript:alert(1)", "//evil.example", "http://insecure.example", "data:text/html,x", " /spolecznosc", "spolecznosc", null, undefined, 5]) {
      expect(linkTarget(href)).toBeNull();
    }
  });

  it("shows visitors only finished buttons with an accepted address", () => {
    const buttons = [{ label: "Dołącz", href: "/auth?tryb=rejestracja" }, { label: "", href: "/o-tnb" }, { label: "Zły", href: "javascript:alert(1)" }, { label: "W toku", href: "" }, { label: "Kanał", href: "https://youtube.com/@tnb" }];
    expect(publicButtons(buttons).map((b) => b.label)).toEqual(["Dołącz", "Kanał"]);
  });

  it("accepts only real detail slugs", () => {
    expect(isContentSlug("ojcostwo-to-sluzba-2")).toBe(true);
    for (const slug of ["", "Zażółć", "a b", "../admin", "a".repeat(121), undefined, 12]) expect(isContentSlug(slug)).toBe(false);
  });
});

describe("normalizePublicPage", () => {
  const page = { id: "00000000-0000-4000-8000-000000000001", slug: "o-tnb", system_key: "o-tnb", title: "O TNB", intro: "Wstęp", sections: [stored], seo_title: "", seo_description: "", published_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-02T10:00:00Z", status: "published", legal_approved: false };

  it("passes a complete public page through", () => {
    expect(normalizePublicPage(page)).toEqual(page);
  });

  it("treats null as not published", () => {
    expect(normalizePublicPage(null)).toBeNull();
    expect(normalizePublicPage(undefined)).toBeNull();
  });

  it("rejects a response that is not a page instead of rendering it", () => {
    for (const raw of [{ ok: true }, { error: "internal_error" }, [], "page", { id: "", slug: "x", title: "y" }, { id: "1", slug: "x" }]) {
      expect(() => normalizePublicPage(raw)).toThrow("nieprawidłową odpowiedź");
    }
  });

  it("fills optional text and never trusts a non-boolean approval flag", () => {
    const out = normalizePublicPage({ id: "1", slug: "regulamin", title: "Regulamin", intro: null, sections: "brak", legal_approved: "true", status: 1, internal_note: "x" });
    expect(out).toEqual({ id: "1", slug: "regulamin", system_key: null, title: "Regulamin", intro: "", sections: [], seo_title: "", seo_description: "", published_at: null, updated_at: "" });
  });
});

describe("public section renderer", () => {
  const render = (sections: unknown) => renderToStaticMarkup(<PageSections sections={sections as PageSection[]} imageSrc={(f) => "/img/" + f} />);

  it("renders stored content: paragraphs, cards and images", () => {
    const html = render([{ ...stored, buttons: [], image: "okladka.jpg", imageAlt: "Ojciec z synem" }, values, { ...newSection("quote"), id: "q1", body: "Czuwaj", quoteAuthor: "Sebastian" }]);
    expect(html).toContain("Nagłówek");
    expect(html).toContain("<p class=\"mt-5");
    // two paragraphs in the text section and two in the cards section intro
    expect(html.match(/<p class="mt-5/g)).toHaveLength(4);
    expect(html).toContain('src="/img/okladka.jpg"');
    expect(html).toContain('alt="Ojciec z synem"');
    expect(html).toContain("Odwaga");
    expect(html).toContain("Wierność");
    expect(html).toContain("„Czuwaj”");
  });

  it("renders a profile with its photo after the name and a semantic timeline without changing standard cards", () => {
    const hero = { ...newSection("hero"), id: "profile1", display: "featured", heading: "Sebastian", body: "Moja historia", image: "portrait.webp", imageAlt: "Zdjęcie ilustracyjne", caption: "Do wymiany" };
    const timeline = { ...values, id: "timeline1", display: "featured", items: [{ title: "2006", body: "Początek drogi" }, { title: "Dzisiaj", body: "Nowy rozdział" }] };
    const html = render([hero, timeline]);
    expect(html).toContain("<h1");
    expect(html).toContain('src="/img/portrait.webp"');
    expect(html).toContain('alt="Zdjęcie ilustracyjne"');
    expect(html).toContain("Do wymiany");
    expect(html).toContain("<ol ");
    expect(html).toContain("Początek drogi");
    expect(html.indexOf("Sebastian")).toBeLessThan(html.indexOf('src="/img/portrait.webp"'));
    expect(html.indexOf('src="/img/portrait.webp"')).toBeLessThan(html.indexOf("Moja historia"));
    expect(render([values])).not.toContain("<ol ");
  });

  it("does not show hidden sections", () => {
    expect(render([{ ...stored, buttons: [], hidden: true, heading: "Ukryty nagłówek" }])).not.toContain("Ukryty nagłówek");
  });

  it("renders damaged rows without throwing", () => {
    const damaged = [
      null, { kind: "columns", items: [{ title: "A" }, null, { body: 3 }] }, { kind: "values", items: "x", body: 5 },
      { kind: "image", image: 9, caption: null }, { kind: "cta", heading: ["x"] }, { kind: "quote" }, { kind: "hero", body: {} }, { kind: "nieznany", body: "Zwykły tekst" },
    ];
    const html = render(damaged);
    expect(html).toContain("Zwykły tekst");
    expect(html).not.toContain("[object Object]");
  });
});
