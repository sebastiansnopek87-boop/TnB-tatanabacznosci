import { createFileRoute } from "@tanstack/react-router";
import { getPublicPage } from "@/lib/api/pages";
import { PageLoadError } from "@/components/pages/PageLoadError";
import { LegalPageView, legalHead } from "@/components/tnb/LegalPageView";

export const Route = createFileRoute("/polityka-cookies")({
  loader: () => getPublicPage({ data: { key: "polityka-cookies" } }),
  head: ({ loaderData }) => legalHead("polityka-cookies", loaderData),
  component: LegalRoutePage,
  // A failed read says nothing about approval, so it must not show the "not approved" notice; noindex stays (no loader data).
  errorComponent: ({ reset }) => <PageLoadError eyebrow="Informacje" title="Polityka cookies" reset={reset} />,
});

function LegalRoutePage() {
  return <LegalPageView slug="polityka-cookies" page={Route.useLoaderData()} />;
}
