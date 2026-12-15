import { createFileRoute, notFound } from "@tanstack/react-router";
import { getPublicPage } from "@/lib/api/pages";
import { CmsPage, cmsHead } from "@/components/pages/CmsPageRoute";
import { PageLoadError } from "@/components/pages/PageLoadError";
import { isContentSlug } from "@/lib/pages";
import { PageHeading, PageShell } from "@/components/tnb/PageShell";

// Additional CMS subpages created in the admin panel.
export const Route = createFileRoute("/strony/$slug")({
  loader: async ({ params }) => {
    if (!isContentSlug(params.slug)) throw notFound();
    const p = await getPublicPage({ data: { slug: params.slug } });
    if (!p) throw notFound();
    return p;
  },
  head: ({ loaderData, params }) => cmsHead(loaderData, "Nie znaleziono", "Strona nie istnieje.", `/strony/${params.slug}`),
  component: SubPage,
  notFoundComponent: NotFoundPage,
  errorComponent: ({ reset }) => <PageLoadError eyebrow="Tata Na Baczności" title="Nie udało się wczytać strony" reset={reset} />,
});

function NotFoundPage() {
  return <PageShell><PageHeading eyebrow="Tata Na Baczności" title="Nie znaleziono strony" intro="Ta strona nie istnieje lub nie jest opublikowana." /></PageShell>;
}

function SubPage() {
  return <CmsPage page={Route.useLoaderData()} eyebrow="Tata Na Baczności" fallbackTitle="" />;
}
