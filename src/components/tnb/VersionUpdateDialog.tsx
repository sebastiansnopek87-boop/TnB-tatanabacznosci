import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RefreshCw, Sparkles, X } from "lucide-react";

declare const __TNB_VERSION__: string;

/**
 * Pobiera identyfikator wersji z publicznego pliku /tnb-version.json.
 * Błędy sieci, HTTP i JSON ignoruje — zwraca pusty ciąg.
 */
async function fetchVersion(signal: AbortSignal): Promise<string> {
  try {
    const res = await fetch("/tnb-version.json", { cache: "no-store", signal });
    if (!res.ok) return "";
    const data = await res.json();
    return typeof data?.version === "string" ? data.version : "";
  } catch {
    return "";
  }
}

/**
 * Dymek o nowej wersji TnB w górnej części strony.
 *
 * Co 60s sprawdza /tnb-version.json i porównuje z __TNB_VERSION__
 * z tnbVersionPlugin (vite.config.ts). Gdy się różnią, pokazuje
 * szklany dymek na górze strony z przyciskiem „Odśwież stronę".
 * Nie odświeża automatycznie. Po zamknięciu nie pokazuje ponownie
 * tego samego wydania w tym samym dokumencie.
 *
 * Mechanizmy bezpieczeństwa: AbortController z 10s timeout,
 * obsługa visibility change, dismissed ref, window.confirm przed reload.
 */
export function VersionUpdateDialog() {
  const [open, setOpen] = useState(false);
  const dismissed = useRef("");
  const latest = useRef("");

  useEffect(() => {
    const current = typeof __TNB_VERSION__ === "string" ? __TNB_VERSION__ : "";
    if (!current) return;

    const controller = new AbortController();
    let inFlight = false;

    async function check() {
      if (inFlight) return;
      inFlight = true;
      const attempt = new AbortController();
      const timeout = setTimeout(() => attempt.abort(), 10_000);
      const onAbort = () => attempt.abort();
      controller.signal.addEventListener("abort", onAbort, { once: true });
      try {
        const v = await fetchVersion(attempt.signal);
        if (controller.signal.aborted) return;
        if (!v || v === current || v === dismissed.current) return;
        latest.current = v;
        setOpen(true);
      } finally {
        clearTimeout(timeout);
        controller.signal.removeEventListener("abort", onAbort);
        inFlight = false;
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") void check();
    }

    void check();
    const interval = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  function handleDismiss() {
    dismissed.current = latest.current;
    setOpen(false);
  }

  function handleReload() {
    if (window.confirm("Odświeżenie strony usunie niezapisane dane. Odświeżyć teraz?")) {
      window.location.reload();
    }
  }

  if (!open) return null;

  return (
    <div
      role="alert"
      aria-live="polite"
      className="tnb-version-toast"
    >
      <div className="tnb-version-toast__glass" />
      <div className="tnb-version-toast__glow" />
      <div className="tnb-version-toast__inner">
        <span className="tnb-version-toast__icon" aria-hidden="true">
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="tnb-version-toast__body">
          <p className="tnb-version-toast__title">Jest nowa wersja TnB</p>
          <p className="tnb-version-toast__desc">Odśwież stronę, żeby zobaczyć ostatnie zmiany.</p>
        </div>
        <div className="tnb-version-toast__actions">
          <Button
            variant="ghost"
            size="sm"
            className="tnb-version-toast__later"
            onClick={handleDismiss}
          >
            Później
          </Button>
          <Button size="sm" className="tnb-version-toast__reload" onClick={handleReload}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Odśwież stronę
          </Button>
        </div>
        <button
          type="button"
          className="tnb-version-toast__close"
          aria-label="Zamknij"
          onClick={handleDismiss}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
