import { getLegalPage, type LegalPage } from "@/config/site-settings";
import type { PublicPage } from "@/lib/pages";
import { legalReady } from "@/lib/legal-pages";
import { PageShell } from "./PageShell";
import { LegalDocumentView } from "./LegalDocumentView";

export function legalHead(slug: LegalPage["slug"], page?: PublicPage | null) {
  const p = getLegalPage(slug);
  const title = `${p.title} — Tata Na Baczności`;
  return {
    meta: [
      { title },
      { name: "description", content: p.description },
      { property: "og:title", content: title },
      { property: "og:description", content: p.description },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
      ...(page && legalReady(slug, page) ? [] : [{ name: "robots", content: "noindex" }]),
    ],
  };
}

export function LegalPageView({ slug, page }: { slug: LegalPage["slug"]; page?: PublicPage | null }) {
  return (
    <PageShell>
      <LegalDocumentView slug={slug} page={page} />
    </PageShell>
  );
}
