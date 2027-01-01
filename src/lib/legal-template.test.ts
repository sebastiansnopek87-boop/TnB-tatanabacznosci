import { describe, expect, it } from "vitest";
import { legalDigest } from "./legal-approval";
import { hasLegalContent } from "./legal-pages";
import { LEGAL_KEYS, type LegalKey } from "./legal-pages";
import { legalTemplate } from "./legal-templates";
import { normalizeSections, type PageDraft } from "./pages";

const baseDraft = (key: LegalKey, sections: ReturnType<typeof legalTemplate>): PageDraft => ({
  slug: key,
  title: key === "regulamin" ? "Regulamin" : key === "polityka-prywatnosci" ? "Polityka prywatności" : "Polityka cookies",
  intro: "",
  sections,
  seo_title: "",
  seo_description: "",
});

describe("legalTemplate", () => {
  for (const key of LEGAL_KEYS) {
    describe(`key: ${key}`, () => {
      it("returns sections with full PageSection shape, plain-text body, § heading, and deterministic id", () => {
        const sections = legalTemplate(key);
        expect(sections.length).toBeGreaterThan(0);
        sections.forEach((s, i) => {
          expect(s.kind).toBe("text");
          expect(s.id).toBe(`${key}-${i + 1}`);
          expect(s.heading).toMatch(new RegExp(`^§ ${i + 1}\\.`));
          expect(typeof s.body).toBe("string");
          expect(s.body.trim().length).toBeGreaterThan(0);
          // Full PageSection shape present
          expect(s).toHaveProperty("eyebrow");
          expect(s).toHaveProperty("layout");
          expect(s).toHaveProperty("display");
          expect(s).toHaveProperty("decorative");
          expect(s).toHaveProperty("image");
          expect(s).toHaveProperty("imageAlt");
          expect(s).toHaveProperty("caption");
          expect(s).toHaveProperty("quoteAuthor");
          expect(s).toHaveProperty("buttons");
          expect(s).toHaveProperty("items");
          expect(s).toHaveProperty("hidden");
        });
      });

      it("has unique ids across all sections", () => {
        const sections = legalTemplate(key);
        const ids = sections.map((s) => s.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it("has legal content (hasLegalContent returns true)", () => {
        expect(hasLegalContent(legalTemplate(key))).toBe(true);
      });

      it("stays unchanged after normalizeSections", () => {
        const original = legalTemplate(key);
        const normalized = normalizeSections(original);
        // After normalization, all heading/body/id values must match
        expect(normalized.map((s) => s.id)).toEqual(original.map((s) => s.id));
        expect(normalized.map((s) => s.heading)).toEqual(original.map((s) => s.heading));
        expect(normalized.map((s) => s.body)).toEqual(original.map((s) => s.body));
      });

      it("produces the same legalDigest from two independent calls", async () => {
        const a = baseDraft(key, legalTemplate(key));
        const b = baseDraft(key, legalTemplate(key));
        const [digestA, digestB] = await Promise.all([legalDigest(a), legalDigest(b)]);
        expect(digestA).toBe(digestB);
        expect(digestA).toMatch(/^[0-9a-f]{64}$/);
      });

      it("editing one copy does not change the next", () => {
        const a = legalTemplate(key);
        const b = legalTemplate(key);
        a[0]!.body = "ZMIENIONA TREŚĆ";
        a[0]!.heading = "ZMIENIONY NAGŁÓWEK";
        expect(b[0]!.body).not.toBe("ZMIENIONA TREŚĆ");
        expect(b[0]!.heading).not.toBe("ZMIENIONY NAGŁÓWEK");
      });

      it("does not contain real operator data", () => {
        const body = legalTemplate(key).map((s) => s.body + " " + s.heading).join(" ");
        // Should not contain a real NIP, REGON, KRS or specific company name
        expect(body).not.toMatch(/NIP:\s*\d{10}/);
        expect(body).not.toMatch(/REGON:\s*\d{9}/);
        expect(body).not.toMatch(/KRS:\s*\d{10}/);
        // Should contain placeholder markers for missing data
        expect(body).toMatch(/DO UZUPEŁNIENIA|DO WERYFIKACJI/);
      });
    });
  }
});
