import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { usePlatformSettings } from "@/hooks/use-platform-settings";
import { fxAttrs, normalizeFx } from "@/lib/visual-effects";

/** Applies admin visual-effect settings to <html> and reveals public page sections on scroll.
 *  Admin routes are excluded; sections stay visible if this never runs. */
export function VisualEffects() {
  const { data } = usePlatformSettings();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const fx = normalizeFx(data?.visual_effects);
  const attrs = fxAttrs(fx);
  const key = JSON.stringify(attrs);

  useEffect(() => {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(attrs)) root.setAttribute(k, v);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const root = document.documentElement;
    if (data?.maintenance_enabled && document.querySelector(".launch-stage") || path.startsWith("/admin") || attrs["data-fx-reveal"] !== "on" || typeof IntersectionObserver === "undefined"
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      root.classList.remove("fx-ready");
      return;
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("fx-in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    let t = 0;
    const scan = () => {
      const vh = window.innerHeight;
      const targets=Array.from(document.querySelectorAll<HTMLElement>("main section:not(.fx-reveal), main > article:not(.fx-reveal), footer:not(.fx-reveal)"))
        .filter(el=>!el.closest("dialog, .launch-stage")&&el.id!=="start")
        .map(el=>({el,visible:el.getBoundingClientRect().top<vh}));
      targets.forEach(({el,visible}) => {
        el.classList.add("fx-reveal");
        // Already on screen: show immediately, never hide visible content.
        if (visible) el.classList.add("fx-in"); else io.observe(el);
      });
      root.classList.add("fx-ready");
    };
    // Page content may be swapped after data loads; re-scan new nodes (debounced).
    const mo = new MutationObserver(records => {
      if(!records.some(r=>Array.from(r.addedNodes).some(n=>n instanceof Element && (n.matches("section,article,footer") || n.querySelector("section,article,footer")))))return;
      window.clearTimeout(t); t = window.setTimeout(scan, 80);
    });
    // Start observing immediately, but delay the first class mutations until the
    // window load event: lazy route subtrees finish hydrating by then, so adding
    // fx-reveal cannot race React hydration (attribute mismatch warning).
    const kick = () => { mo.observe(document.body, { childList: true, subtree: true }); t = window.setTimeout(scan, 60); };
    let frame=0;
    if (document.readyState === "complete") frame=requestAnimationFrame(kick);
    else window.addEventListener("load", kick, { once: true });
    return () => { cancelAnimationFrame(frame); window.clearTimeout(t); window.removeEventListener("load", kick); io.disconnect(); mo.disconnect(); };
  }, [path, key, data?.maintenance_enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
