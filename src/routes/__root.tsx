import { EntryController } from "@/components/tnb/EntryIntro";
import { CookieConsent } from "@/components/tnb/CookieConsent";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, Link, createRootRouteWithContext, useRouter, useRouterState, HeadContent } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { createAuthLifecycle } from "@/lib/auth-lifecycle";
import { useAuth } from "@/hooks/use-auth";
import { createPortal } from "react-dom";

import { Toaster } from "../components/ui/sonner";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { supabase } from "@/integrations/supabase/client";
import { LoadingMark } from "@/components/tnb/LoadingMark";
import { MaintenanceGate } from "@/components/tnb/MaintenanceGate";
import { VisualEffects } from "@/components/tnb/VisualEffects";
import { ModuleGate } from "@/components/tnb/ModuleGate";
import { useModuleVisibility } from "@/hooks/use-module-visibility";
import { PodcastPlaybackProvider } from "@/components/podcast/PodcastPlayback";
import { ViewportSupportNotice } from "@/components/tnb/ViewportSupportNotice";
import { VersionUpdateDialog } from "@/components/tnb/VersionUpdateDialog";
import { brandSrc, useBrand } from "@/hooks/use-brand-settings";

// Applies admin-set branding (favicon, share image, homepage SEO) to the document head.
// Public brand asset URLs are served through Supabase Edge Functions and validated
// against the active platform_settings.brand_settings references.
function BrandHead() {
  const brand = useBrand();
  useEffect(()=>{
    if(!brand)return;
    const link=document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const href=brandSrc(brand.favicon||brand.logo)||"data:,";
    if(link&&link.getAttribute("href")!==href)link.href=href;
  },[brand]);
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    if (!brand) return;
    const src = (v: string) => brandSrc(v) ?? "";
    const undo: Array<() => void> = [];
    function apply(selector: string, create: () => HTMLElement, attr: string, value: string) {
      const current = document.querySelector<HTMLElement>(selector);
      const element = current ?? create();
      const prior = element.getAttribute(attr);
      element.setAttribute(attr, value);
      if (!current) document.head.appendChild(element);
      undo.push(() => {
        if (element.getAttribute(attr) !== value) return;
        if (!current) element.remove();
        else if (prior === null) element.removeAttribute(attr);
        else element.setAttribute(attr, prior);
      });
    }
    if (brand.og_image) {
      const abs = new URL(src(brand.og_image), window.location.origin).href;
      for (const [attribute, key] of [["property","og:image"],["name","twitter:image"]] as const) {
        const selector = 'meta[' + attribute + '="' + key + '"]';
        if (path !== "/" && document.querySelector(selector)) continue;
        apply(selector, () => {
          const meta = document.createElement("meta"); meta.setAttribute(attribute,key); return meta;
        }, "content", abs);
      }
    }
    if (path === "/") {
      if (brand.public_title) {
        document.title = brand.public_title;
        document.querySelector('meta[property="og:title"]')?.setAttribute("content", brand.public_title);
      }
      if (brand.public_description) {
        document.querySelector('meta[name="description"]')?.setAttribute("content", brand.public_description);
        document.querySelector('meta[property="og:description"]')?.setAttribute("content", brand.public_description);
      }
    }
    return () => { for (const reset of undo) reset(); };
  }, [brand, path]);
  return null;
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Nie znaleziono strony</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Strona, której szukasz, nie istnieje albo została przeniesiona.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Strona główna
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Nie udało się wczytać strony
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Wystąpił błąd podczas wczytywania. Spróbuj ponownie albo wróć na stronę główną.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Spróbuj ponownie
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Strona główna
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => {
    const refresh = (e: StorageEvent) => {
      if (e.key === "tnb-brand-saved") {
        void queryClient.invalidateQueries({ queryKey: ["platform-settings-public"] });
        void queryClient.invalidateQueries({ queryKey: ["admin-brand-settings"] });
      }
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [queryClient]);
  const router = useRouter();
  const { user } = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    const lifecycle = createAuthLifecycle({
      clear: () => {
        queryClient.clear();
        router.clearCache();
      },
      refresh: () => {
        void router.invalidate();
        void queryClient.invalidateQueries();
      },
      recover: () => {
        if (window.location.pathname !== "/reset-password") {
          void router.navigate({ to: "/reset-password", replace: true });
        }
      },
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      lifecycle.handle(event, session?.user.id ?? null);
    });
    return () => {
      data.subscription.unsubscribe();
      lifecycle.dispose();
    };
  }, [router, queryClient]);


  return (
    <QueryClientProvider client={queryClient}>
      {createPortal(<HeadContent />, document.head)}
      <BrandHead />
      <NavigationMotion />
      <VisualEffects />
      <ViewportSupportNotice />
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <EntryController path={path} />
      <MaintenanceGate><PersistentAudioShell account={user?.id ?? "guest"} path={path}><ModuleGate><Outlet key={path === "/auth" || path === "/reset-password" ? "auth-flow" : user?.id ?? "guest"} /></ModuleGate></PersistentAudioShell></MaintenanceGate>
      <CookieConsent path={path} />
      <VersionUpdateDialog />
      <Toaster position="bottom-right" />
    </QueryClientProvider>
  );
}


// The player is mounted outside the route outlet; changing accounts, hiding the
// podcast module or opening the admin panel discards the old audio session.
function PersistentAudioShell({ account, path, children }: { account: string; path: string; children: ReactNode }) {
  const { visiblePath } = useModuleVisibility();
  const scope = path.startsWith("/admin") ? "admin" : visiblePath("/podcast") ? "public" : "hidden";
  return <PodcastPlaybackProvider key={account + ":" + scope} account={account}>{children}</PodcastPlaybackProvider>;
}

function NavigationMotion(){
 const pending=useRouterState({select:s=>s.isLoading});
 const route=useRouterState({select:s=>s.resolvedLocation?.pathname});
 useEffect(()=>{
   if(!route||document.documentElement.dataset["fx"]==="off"||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
   const frame=requestAnimationFrame(()=>{
     document.querySelector("main")?.animate?.([{opacity:0.87},{opacity:1}],{duration:165,easing:"ease-out"});
   });
   return ()=>cancelAnimationFrame(frame);
 },[route]);
 return pending?<LoadingMark floating/>:null;
}
