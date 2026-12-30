import { getSupabaseBaseUrl } from "@/lib/supabase-url";
import type { TextFormat } from "./rich-text";
// Shared, browser-safe model for CMS pages (O TNB, Moja historia and future subpages).
export type PageButton = { label: string; href: string };
export type PageItem = { title: string; body: string; href?: string; cta?: string; image?: string; alt?: string };
export const HOME_KINDS = ["home_cinematic", "home_hero", "home_articles", "home_community", "home_quicknav", "home_pillars", "home_tiles", "home_quote_newsletter"] as const;
export type HomeKind = (typeof HOME_KINDS)[number];
export const isHomeKind = (k: string): k is HomeKind => (HOME_KINDS as readonly string[]).includes(k);
export type SectionKind = "hero" | "text" | "values" | "columns" | "quote" | "image" | "cta" | HomeKind;
export type ImageDisplay = "full" | "inset" | "featured";
export const IMAGE_DISPLAY: Record<ImageDisplay, string> = { full: "Pełna szerokość", inset: "W kolumnie tekstu", featured: "Wyróżniony blok" };
export type PageSection = {
  id: string;
  kind: SectionKind;
  eyebrow: string;
  layout: "left" | "right"; // image side for hero/text sections
  display: ImageDisplay; // how an "image" section is shown
  decorative: boolean; // decorative images get empty alt text
  heading: string;
  body: string;
  image: string | null; // storage file name inside the page folder
  imageAlt: string;
  caption: string;
  quoteAuthor: string;
  buttons: PageButton[];
  items: PageItem[]; // value cards or the two columns of a comparison
  hidden?: boolean; // hidden sections stay in the page but are not shown publicly
  optional?: boolean; // "opcjonalna treść": intentionally empty, no pre-publish warning
  textFormats?: Record<string, TextFormat>;
  settings?: Record<string, string>; // home-page blocks: named text fields and appearance options
};
export type PublicPage = {
  id: string; slug: string; system_key: string | null; title: string; intro: string;
  sections: PageSection[]; seo_title: string; seo_description: string; published_at: string | null; updated_at: string;
  status?: string; legal_approved?: boolean;
};

export const SYSTEM_PAGES: Record<string, { path: string; label: string }> = {
  "home": { path: "/", label: "Strona główna" },
  "o-tnb": { path: "/o-tnb", label: "O TNB" },
  "moja-historia": { path: "/moja-historia", label: "Moja historia" },
  "regulamin": { path: "/regulamin", label: "Regulamin" },
  "polityka-prywatnosci": { path: "/polityka-prywatnosci", label: "Polityka prywatności" },
  "polityka-cookies": { path: "/polityka-cookies", label: "Polityka cookies" },
};
export const pagePath = (p: { slug: string; system_key: string | null }) =>
  (p.system_key && SYSTEM_PAGES[p.system_key]?.path) || `/strony/${p.slug}`;

export const PAGE_STATUS: Record<string, string> = { draft: "Szkic", published: "Opublikowana", archived: "Zarchiwizowana" };

export const SECTION_KINDS: Record<SectionKind, string> = {
  home_cinematic: "Strona główna: pięć historii",
  hero: "Otwarcie strony", text: "Tekst (opcjonalnie ze zdjęciem)", values: "Karty wartości", columns: "Dwie kolumny (listy)",
  quote: "Cytat", image: "Zdjęcie", cta: "Wezwanie do działania",
  home_hero: "Strona główna: otwarcie", home_articles: "Strona główna: artykuły", home_community: "Strona główna: rozmowy społeczności",
  home_quicknav: "Strona główna: skróty", home_pillars: "Strona główna: filary", home_tiles: "Strona główna: kafelki", home_quote_newsletter: "Strona główna: cytat i newsletter",
};

export const newSection = (kind: SectionKind = "text"): PageSection => ({
  id: Math.random().toString(36).slice(2, 10), kind, eyebrow: "", layout: "right", display: "full", decorative: false, heading: "", body: "", image: null, imageAlt: "", caption: "", quoteAuthor: "", buttons: [], hidden: false,
  items: kind === "columns" ? [{ title: "", body: "" }, { title: "", body: "" }] : [],
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v : "");
const KNOWN_KINDS = new Set<string>(["hero", "text", "values", "columns", "quote", "image", "cta", ...HOME_KINDS]);
const TEXT_FIELDS = ["eyebrow", "heading", "body", "imageAlt", "caption", "quoteAuthor"] as const;
const ITEM_OPTIONAL = ["href", "cta", "image", "alt"] as const;

function cleanItem(raw: Record<string, unknown>): PageItem {
  const ok = typeof raw["title"] === "string" && typeof raw["body"] === "string" && ITEM_OPTIONAL.every((k) => raw[k] === undefined || typeof raw[k] === "string");
  if (ok) return raw as PageItem;
  const item: Record<string, unknown> = { ...raw, title: text(raw["title"]), body: text(raw["body"]) };
  for (const k of ITEM_OPTIONAL) if (typeof item[k] !== "string") delete item[k];
  return item as PageItem;
}
const cleanButton = (raw: Record<string, unknown>): PageButton =>
  typeof raw["label"] === "string" && typeof raw["href"] === "string" ? (raw as PageButton) : { ...raw, label: text(raw["label"]), href: text(raw["href"]) };

// Stored rows are JSON that any renderer must be able to trust: older rows lack newer fields and a
// damaged row may carry wrong types. Well-formed sections come back unchanged (same keys and values,
// so legal digests stay stable); anything else is repaired to a safe default instead of crashing a page.
export const normalizeSections = (raw: unknown): PageSection[] => {
  const sections = (Array.isArray(raw) ? raw : []).filter(isRecord);
  const ids = new Set<string>();
  // Reserve ids already present in the data so a generated id never collides with another section.
  const reserved = new Set(sections.map((s) => s["id"]).filter((id): id is string => typeof id === "string" && id !== ""));
  return sections.map((s, index) => {
    const kind = (typeof s["kind"] === "string" && KNOWN_KINDS.has(s["kind"]) ? s["kind"] : "text") as SectionKind;
    const out: Record<string, unknown> = {
      ...newSection(kind), ...s, kind,
      items: Array.isArray(s["items"]) ? s["items"].filter(isRecord).map(cleanItem) : [],
      buttons: Array.isArray(s["buttons"]) ? s["buttons"].filter(isRecord).map(cleanButton) : [],
    };
    // A missing or repeated id would give React unstable or duplicate keys.
    if (typeof s["id"] !== "string" || !s["id"] || ids.has(s["id"])) {
      let id = `auto${index}`;
      for (let n = 1; reserved.has(id) || ids.has(id); n++) id = `auto${index}-${n}`;
      out["id"] = id;
    }
    ids.add(out["id"] as string);
    for (const k of TEXT_FIELDS) if (typeof out[k] !== "string") out[k] = "";
    if (out["layout"] !== "left" && out["layout"] !== "right") out["layout"] = "right";
    if (out["display"] !== "full" && out["display"] !== "inset" && out["display"] !== "featured") out["display"] = "full";
    if (typeof out["decorative"] !== "boolean") out["decorative"] = false;
    if (typeof out["image"] !== "string" || !out["image"]) out["image"] = null;
    // A non-boolean flag still hides: never show what was meant to stay hidden.
    if (typeof out["hidden"] !== "boolean") out["hidden"] = Boolean(out["hidden"]);
    if ("optional" in out && typeof out["optional"] !== "boolean") out["optional"] = Boolean(out["optional"]);
    if ("textFormats" in out && !isRecord(out["textFormats"])) delete out["textFormats"];
    if ("settings" in out) {
      const settings = out["settings"];
      if (!isRecord(settings)) delete out["settings"];
      else if (Object.values(settings).some((v) => typeof v !== "string")) out["settings"] = Object.fromEntries(Object.entries(settings).filter(([, v]) => typeof v === "string"));
    }
    return out as PageSection;
  });
};

// The public page read is the only CMS response rendered for guests; check its shape before use.
// null = not found / not published; a non-null value of the wrong shape is a failed read, not a missing page.
export function normalizePublicPage(raw: unknown): PublicPage | null {
  if (raw === null || raw === undefined) return null;
  if (!isRecord(raw) || typeof raw["id"] !== "string" || !raw["id"] || typeof raw["slug"] !== "string" || typeof raw["title"] !== "string") {
    throw new Error("Usługa stron zwróciła nieprawidłową odpowiedź.");
  }
  return {
    id: raw["id"], slug: raw["slug"], system_key: typeof raw["system_key"] === "string" ? raw["system_key"] : null,
    title: raw["title"], intro: text(raw["intro"]), sections: normalizeSections(raw["sections"]),
    seo_title: text(raw["seo_title"]), seo_description: text(raw["seo_description"]),
    published_at: typeof raw["published_at"] === "string" ? raw["published_at"] : null, updated_at: text(raw["updated_at"]),
    ...(typeof raw["status"] === "string" ? { status: raw["status"] } : {}),
    ...(typeof raw["legal_approved"] === "boolean" ? { legal_approved: raw["legal_approved"] } : {}),
  };
}

// These editorial illustrations are shipped with the SPA, not stored in the private page-images bucket.
// Scope the fixed, public assets to the existing O TNB page and exact filenames; uploads still use Storage.
const aboutPageId = "bf449c3d-b94d-4eb5-8676-de05f7a6f00f";
const aboutImages = new Set(["otnb-hero-v2.webp", "otnb-why-v2.webp", "otnb-closing-v2.webp"]);

const storyPageId = "819e26a8-a942-485f-9cd2-41c9a2ae96d4";
const storyImages = new Set(["mh-portrait-v2.webp", "mh-service-v2.webp", "mh-family-v2.webp", "mh-writing-v2.webp"]);

export const bundledPageImageUrl = (pageId: string, file: string): string | undefined => {
  if (pageId === aboutPageId && aboutImages.has(file)) return "/otnb/" + file;
  if (pageId === storyPageId && storyImages.has(file)) return "/moja-historia-media/" + file;
  return undefined;
};

export const pageImageUrl = (pageId: string, file: string) => {
  const local = bundledPageImageUrl(pageId, file);
  if (local) return local;
  const base = getSupabaseBaseUrl();
  return base + "/functions/v1/tnb-pages?image=" + encodeURIComponent(pageId + "/" + file);
};

// Internal links start with "/", external must be https; anything else is rejected.
export const isSafeHref = (h: string) => /^\/(?!\/)[\w\-/#?=&.%]*$/.test(h) || /^https:\/\/\S+$/.test(h) || /^mailto:\S+$/.test(h);

// Builder draft: the editable copy of a page; publishing copies it to the public columns.
export type PageDraft = { slug: string; title: string; intro: string; sections: PageSection[]; seo_title: string; seo_description: string };
export type PageVersion = { id: string; kind: "draft" | "publish" | "restore"; created_at: string; snapshot: PageDraft };


// Buttons shown to visitors: a label and an address the site accepts. The editor keeps unfinished ones.
export const publicButtons = (buttons: PageButton[]) => buttons.filter((b) => b.label.trim() !== "" && isSafeHref(b.href));

// How a CMS address is opened: inside the app (without reloading it), in a new tab, by the mail client, or not at all.
export type LinkTarget = { kind: "internal"; plain: boolean } | { kind: "external"; newTab: boolean } | null;
export function linkTarget(href: unknown): LinkTarget {
  if (typeof href !== "string" || !isSafeHref(href)) return null;
  if (href.startsWith("/")) return { kind: "internal", plain: !/[?#]/.test(href) };
  return { kind: "external", newTab: href.startsWith("https://") };
}

// Public detail addresses for articles, episodes, meetings and CMS subpages.
export const isContentSlug = (slug: unknown): slug is string => typeof slug === "string" && /^[a-z0-9-]{1,120}$/.test(slug);
