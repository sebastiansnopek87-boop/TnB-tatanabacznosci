import { normalizeSections, type PageDraft, type PublicPage } from "./pages.ts";
import { isLegalKey } from "./legal-pages.ts";
import { approvalDetail, isLegalApprovalVerified, legalDigest } from "./legal-approval.ts";

const PUBLIC_PAGE_COLUMNS = "id, slug, system_key, title, intro, sections, seo_title, seo_description, published_at, updated_at, status";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase row shape is normalized at this boundary.
function publicPageShape(row: any): PublicPage {
  return {
    id: row.id, slug: row.slug, system_key: row.system_key ?? null,
    title: row.title, intro: row.intro, sections: normalizeSections(row.sections),
    seo_title: row.seo_title, seo_description: row.seo_description,
    published_at: row.published_at ?? null, updated_at: row.updated_at, status: row.status,
  } as PublicPage;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase query client is isolated behind this read-only adapter.
export async function getPublicPage(db: any, input: { key?: string; slug?: string }): Promise<PublicPage | null> {
  let query = db.from("site_pages").select(PUBLIC_PAGE_COLUMNS).eq("status", "published");
  if (input.key) query = query.eq("system_key", input.key);
  else if (input.slug) query = query.eq("slug", input.slug).is("system_key", null);
  else return null;

  const { data: row, error } = await query.maybeSingle();
  if (error || !row) return null;
  const page = publicPageShape(row);
  if (!isLegalKey(row.system_key)) return page;

  const digest = await legalDigest(page as unknown as PageDraft);
  const publishedAt = row.published_at ? new Date(row.published_at).toISOString() : null;
  const { data: versions, error: versionError } = await db.from("site_page_versions")
    .select("id, snapshot, created_by")
    .eq("page_id", row.id).eq("kind", "publish")
    .contains("snapshot", { _legal: { digest, publishedAt } });

  let approved = false;
  if (!versionError) for (const version of versions ?? []) {
    const { data: events, error: eventError } = await db.from("admin_events").select("type, actor, object_kind, object_id, result, detail")
      .eq("type", "legal_document_approved").eq("object_kind", "page")
      .eq("object_id", row.id).eq("actor", version.created_by ?? "").eq("result", "ok")
      .eq("detail", approvalDetail(version.id, digest)).limit(1);
    if (!eventError && await isLegalApprovalVerified({
      pageId: row.id, page: page as unknown as PageDraft, publishedAt,
      version, events: events ?? [],
    })) {
      approved = true;
      break;
    }
  }
  return { ...page, legal_approved: approved } as PublicPage;
}
