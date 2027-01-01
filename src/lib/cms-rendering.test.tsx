import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { PageSections } from "@/components/pages/PageView";
import { LegalDocumentView } from "@/components/tnb/LegalDocumentView";
import { legalDigest } from "./legal-approval";
import { hasLegalContent } from "./legal-pages";
import { LEGAL_KEYS, type LegalKey } from "./legal-pages";
import { isContentSlug, linkTarget, newSection, normalizePublicPage, normalizeSections, publicButtons, type PageSection, type PublicPage } from "./pages";

// Mocks so LegalDocumentView can render in SSR without a router or query provider.
const mockPlatform = vi.hoisted(() => ({ data: null as Record<string, unknown> | null }));
vi.mock("@/hooks/use-platform-settings", () => ({ usePlatformSettings: () => mockPlatform }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, Link: ({ to, children, ...props }: { to: string; children: ReactNode; [k: string]: unknown }) => <a href={to} {...props}>{children}</a> };
});

// Test fixtures only: shapes as stored in site_pages.sections / articles.sections.
const stored = {
  id: "abc123", kind: "text" as const, eyebrow: "Wstęp", layout: "right" as const, display: "full" as const, decorative: false, heading: "Nagłówek", body: "Akapit pierwszy.\n\nAkapit drugi.",
  image: null, imageAlt: "", caption: "", quoteAuthor: "", buttons: [{ label: "Dołącz", href: "/auth?tryb=rejestracja" }], items: [], hidden: false, optional: false,
};
const values = { ...stored, id: "val1", kind: "values" as const, buttons: [], items: [{ title: "Odwaga", body: "Opis wartości" }, { title: "Wierność", body: "Drugi opis" }] };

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

describe("LegalDocumentView", () => {
  const readyPage = (slug: LegalKey = "regulamin", sections: PageSection[] = [{ ...stored, id: "s1", buttons: [], heading: "§ 1. Postanowienia ogólne", body: "Treść regulaminu." }, { ...stored, id: "s2", buttons: [], heading: "§ 2. Definicje", body: "Definicje pojęć." }, { ...stored, id: "s3", buttons: [], heading: "§ 3. Konto", body: "Zasady konta." }]): PublicPage => ({
    id: "00000000-0000-4000-8000-000000000010",
    slug,
    system_key: slug,
    title: slug === "regulamin" ? "Regulamin" : slug === "polityka-prywatnosci" ? "Polityka prywatności" : "Polityka cookies",
    intro: "Opis dokumentu.",
    sections,
    seo_title: "",
    seo_description: "",
    published_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
    status: "published",
    legal_approved: true,
  });
  const render = (slug: LegalKey, page: PublicPage | null, platformData: Record<string, unknown> | null = null) => {
    mockPlatform.data = platformData;
    return renderToStaticMarkup(<LegalDocumentView slug={slug} page={page} />);
  };

  it("renders a ready document with title, TOC, anchored sections and content", () => {
    const html = render("regulamin", readyPage());
    expect(html).toContain("Regulamin");
    expect(html).toContain("Spis treści");
    expect(html).toContain("§ 1. Postanowienia ogólne");
    expect(html).toContain("Treść regulaminu.");
    expect(html).toContain('id="legal-section-');
    // Three sections → TOC with three entries
    expect(html.match(/legal-toc-desktop/g)).toBeTruthy();
  });

  it("shows the alert and no TOC or print button when the document is missing (null)", () => {
    const html = render("regulamin", null);
    expect(html).toContain("Treść wymaga uzupełnienia");
    expect(html).not.toContain("Spis treści");
    expect(html).not.toContain("Drukuj");
  });

  it("shows the alert when the page exists but is not approved", () => {
    const unapproved = { ...readyPage(), legal_approved: false };
    const html = render("regulamin", unapproved);
    expect(html).toContain("Treść wymaga uzupełnienia");
    expect(html).not.toContain("Drukuj");
  });

  it("hides TOC when fewer than 3 sections have a heading", () => {
    const two = readyPage("regulamin", [{ ...stored, id: "a", buttons: [], heading: "§ 1. A", body: "Treść A." }, { ...stored, id: "b", buttons: [], heading: "§ 2. B", body: "Treść B." }]);
    const html = render("regulamin", two);
    expect(html).not.toContain("Spis treści");
    // Content still renders
    expect(html).toContain("Treść A.");
  });

  it("renders unique anchors even with repeated headings", () => {
    const same = readyPage("regulamin", [
      { ...stored, id: "x1", buttons: [], heading: "§ 1. Duplikat", body: "A." },
      { ...stored, id: "x2", buttons: [], heading: "§ 2. Duplikat", body: "B." },
      { ...stored, id: "x3", buttons: [], heading: "§ 3. Duplikat", body: "C." },
    ]);
    const html = render("regulamin", same);
    const anchors = html.match(/id="legal-section-[^"]+"/g);
    expect(anchors).toHaveLength(3);
    expect(new Set(anchors).size).toBe(3);
  });

  it("shows the publication date in a time element when published_at is valid", () => {
    const html = render("regulamin", readyPage());
    expect(html).toContain("<time");
    expect(html).toContain("Data publikacji:");
  });

  it("hides the date when published_at is null", () => {
    const noDate = { ...readyPage(), published_at: null };
    const html = render("regulamin", noDate);
    expect(html).not.toContain("Data publikacji");
    expect(html).not.toContain("<time");
  });

  it("hides the date when published_at is invalid", () => {
    const badDate = { ...readyPage(), published_at: "not-a-date" };
    const html = render("regulamin", badDate);
    expect(html).not.toContain("Data publikacji");
  });

  it("renders the operator data block from platform settings", () => {
    const html = render("regulamin", readyPage(), {
      company_legal_name: "Firma Testowa",
      company_nip: "1234567890",
      contact_email: "kontakt@test.pl",
    });
    expect(html).toContain("Dane operatora TnB");
    expect(html).toContain("Firma Testowa");
    expect(html).toContain("1234567890");
    expect(html).toContain("kontakt@test.pl");
    expect(html).toContain('id="legal-operator"');
  });

  it("hides the operator block when all company and contact fields are empty", () => {
    const html = render("regulamin", readyPage(), {});
    expect(html).not.toContain("Dane operatora TnB");
    expect(html).not.toContain('id="legal-operator"');
  });

  it("shows the operator block when only contact email is provided", () => {
    const html = render("regulamin", readyPage(), { contact_email: "kontakt@test.pl" });
    expect(html).toContain("Dane operatora TnB");
    expect(html).toContain("kontakt@test.pl");
  });

  it("shows address from any address field, not just street", () => {
    const html = render("regulamin", readyPage(), { company_address_city: "Warszawa" });
    expect(html).toContain("Warszawa");
  });

  it("renders navigation between three documents with current marked", () => {
    const html = render("regulamin", readyPage());
    expect(html).toContain("Dokumenty");
    expect(html).toContain("Regulamin");
    expect(html).toContain("Polityka prywatności");
    expect(html).toContain("Polityka cookies");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Czytasz teraz");
  });

  it("renders CookieSettings on /polityka-cookies even when not ready", () => {
    const html = render("polityka-cookies", null);
    expect(html).toContain("Zmień ustawienia cookies");
  });

  it("does not render CookieSettings on other documents", () => {
    const html = render("regulamin", readyPage("regulamin"));
    expect(html).not.toContain("Zmień ustawienia cookies");
  });

  it("renders older content blocks (cards, images, buttons) from stored sections", () => {
    const page = readyPage("regulamin", [
      { ...values, buttons: [], id: "v1" },
      { ...stored, id: "t1", buttons: [], heading: "§ 2. Test", body: "Treść sekcji." },
      { ...stored, id: "t2", buttons: [], heading: "§ 3. Test2", body: "Treść2." },
    ]);
    const html = render("regulamin", page);
    expect(html).toContain("Odwaga");
    expect(html).toContain("Wierność");
  });
});
