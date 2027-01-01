import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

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
 * Wykrywa nową wersję aplikacji porównując identyfikator załadowanego buildu
 * (__TNB_VERSION__) z identyfikatorem z /tnb-version.json. Gdy się różnią,
 * pokazuje okienko z przyciskiem „Odśwież stronę". Nie odświeża automatycznie.
 * Po zamknięciu nie pokazuje ponownie tego samego wydania w tym samym dokumencie.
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

  function handleClose(next: boolean) {
    if (!next && open) dismissed.current = latest.current;
    setOpen(next);
  }

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="border-gold/30 bg-card">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-semibold uppercase">
            Jest nowa wersja TnB
          </DialogTitle>
          <DialogDescription className="text-[0.95rem] leading-[1.75] text-foreground/80">
            Odśwież stronę, żeby zobaczyć ostatnie zmiany.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex justify-end gap-3">
          <Button variant="outline" onClick={() => handleClose(false)}>Później</Button>
          <Button onClick={() => { if (window.confirm("Odświeżenie strony usunie niezapisane dane. Odświeżyć teraz?")) window.location.reload(); }}>
            <RefreshCw className="mr-2 h-4 w-4" /> Odśwież stronę
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
