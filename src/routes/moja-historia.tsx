import { createFileRoute } from "@tanstack/react-router";
import { getPublicPage } from "@/lib/api/pages";
import { PageLoadError } from "@/components/pages/PageLoadError";
import { CmsPage, cmsHead } from "@/components/pages/CmsPageRoute";

const DESC = "Historia, która stoi za Tata Na Baczności — osobista opowieść Sebastiana.";

export const Route = createFileRoute("/moja-historia")({
  loader: () => getPublicPage({ data: { key: "moja-historia" } }),
  head: ({ loaderData }) => cmsHead(loaderData, "Moja historia", DESC, "/moja-historia"),
  component: StoryPage,
  errorComponent: ({ reset }) => <PageLoadError eyebrow="Tata Na Baczności" title="Moja historia" reset={reset} />,
});

function StoryPage() {
  return <CmsPage page={Route.useLoaderData()} eyebrow="Tata Na Baczności" fallbackTitle="Moja historia" />;
}
