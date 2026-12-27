import { getPublicPlatformSettings } from "@/lib/api/platform";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  if(typeof window!=="undefined")void queryClient.prefetchQuery({
    queryKey:["platform-settings-public"],queryFn:getPublicPlatformSettings,staleTime:60000
  });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
