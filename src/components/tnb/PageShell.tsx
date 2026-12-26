import { lazy,Suspense,type ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

import { useRouterState } from "@tanstack/react-router";
import { layouts } from "@/lib/studio";
const ModuleLayout=lazy(()=>import("./ModuleLayout").then(m=>({default:m.ModuleLayout})));
export function PageShell({ children }: { children: ReactNode }) {
  const path=useRouterState({select:s=>s.location.pathname}).replace(/^\/|\/$/g,"");
  const enabled=layouts.some(([key])=>key!=="menu"&&key===path);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="flex-1">
        {enabled && <Suspense fallback={null}><ModuleLayout path={path} below={false}/></Suspense>}
        {children}
        {enabled && <Suspense fallback={null}><ModuleLayout path={path} below/></Suspense>}
      </main>
      <SiteFooter />
    </div>
  );
}

export function PageHeading({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  const showLabel = eyebrow?.trim() && eyebrow.trim().toLocaleLowerCase("pl") !== title.trim().toLocaleLowerCase("pl");
  return (
    <div className="border-b border-border/60 px-5 py-5 lg:px-14 lg:py-7">
      {showLabel && <p className="eyebrow mb-2 text-gold">{eyebrow}</p>}
      <h1 className="font-display text-[2.1rem] font-semibold uppercase leading-none tracking-[0.02em] text-foreground sm:text-[2.75rem]">
        {title}
      </h1>
      {intro && <p className="mt-3 max-w-2xl text-[0.95rem] leading-relaxed text-foreground/80">{intro}</p>}
    </div>
  );
}
