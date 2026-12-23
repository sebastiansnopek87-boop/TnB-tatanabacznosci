import { useEffect, useState } from "react";

const MIN_SUPPORTED_WIDTH = 320;

/**
 * Warns only when the CSS layout viewport is narrower than the minimum
 * supported layout width. Device-pixel resolution is deliberately not used:
 * DPR and physical screen resolution must not trigger false warnings.
 */
export function ViewportSupportNotice() {
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);

  useEffect(() => {
    const updateWidth = () => {
      setViewportWidth(Math.round(document.documentElement.clientWidth || window.innerWidth));
    };

    updateWidth();
    window.addEventListener("resize", updateWidth, { passive: true });
    window.addEventListener("orientationchange", updateWidth, { passive: true });

    return () => {
      window.removeEventListener("resize", updateWidth);
      window.removeEventListener("orientationchange", updateWidth);
    };
  }, []);

  if (viewportWidth === null || viewportWidth >= MIN_SUPPORTED_WIDTH) return null;

  return (
    <aside
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className="border-b border-amber-400/50 bg-amber-950 px-4 py-3 text-amber-50"
    >
      <div className="mx-auto max-w-7xl text-sm leading-relaxed">
        <strong className="font-semibold">Ograniczona szerokość ekranu.</strong>{" "}
        Obszar strony ma {viewportWidth} px. Przy szerokości mniejszej niż 320 px
        niektóre elementy mogą być trudniejsze w obsłudze. Obróć urządzenie
        poziomo lub skorzystaj z szerszego ekranu, aby wygodnie używać wszystkich
        funkcji TnB.
      </div>
    </aside>
  );
}
