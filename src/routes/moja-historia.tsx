import { createFileRoute } from "@tanstack/react-router";
import { getPublicPage } from "@/lib/api/pages";
import { PageLoadError } from "@/components/pages/PageLoadError";
import { PageView } from "@/components/pages/PageView";
import { pageImageUrl } from "@/lib/pages";
import { CmsPage, cmsHead } from "@/components/pages/CmsPageRoute";

const DESC = "Historia, która stoi za Tata Na Baczności — osobista opowieść Sebastiana.";

export const Route = createFileRoute("/moja-historia")({
  loader: () => getPublicPage({ data: { key: "moja-historia" } }),
  head: ({ loaderData }) => cmsHead(loaderData, "Moja historia", DESC, "/moja-historia"),
  component: StoryPage,
  errorComponent: ({ reset }) => <PageLoadError eyebrow="Tata Na Baczności" title="Moja historia" reset={reset} />,
});

function StoryPage() {
  const page=Route.useLoaderData();
  if(page)return <PageView story eyebrow="Moja historia" title={page.title} intro={page.intro} sections={page.sections} imageSrc={file=>pageImageUrl(page.id,file)}/>;
  return <CmsPage page={page} eyebrow="Tata Na Baczności" fallbackTitle="Moja historia" />;
}
