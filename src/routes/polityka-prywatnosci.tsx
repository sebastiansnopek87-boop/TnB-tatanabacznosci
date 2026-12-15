import { createFileRoute } from "@tanstack/react-router";
import { getPublicPage } from "@/lib/api/pages";
import { PageLoadError } from "@/components/pages/PageLoadError";
import { LegalPageView, legalHead } from "@/components/tnb/LegalPageView";

export const Route = createFileRoute("/polityka-prywatnosci")({
  loader: () => getPublicPage({ data: { key: "polityka-prywatnosci" } }),
  head: ({ loaderData }) => legalHead("polityka-prywatnosci", loaderData),
  component: LegalRoutePage,
  // A failed read says nothing about approval, so it must not show the "not approved" notice; noindex stays (no loader data).
  errorComponent: ({ reset }) => <PageLoadError eyebrow="Informacje" title="Polityka prywatności" reset={reset} />,
});

function LegalRoutePage() {
  return <LegalPageView slug="polityka-prywatnosci" page={Route.useLoaderData()} />;
}
