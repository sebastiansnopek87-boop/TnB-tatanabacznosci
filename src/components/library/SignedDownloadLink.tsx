import { useEffect, useState } from "react";
import { SIGNED_URL_USABLE_MS, isUrlFresh } from "@/lib/library-files";

const gold = "inline-block bg-gold px-6 py-3 text-[0.72rem] uppercase tracking-[0.14em] text-primary-foreground hover:bg-gold-bright disabled:opacity-60";

// A signed file address works for a few minutes. While it does, this is the download link;
// afterwards it becomes a button that asks for a new address instead of leading to a dead one.
export function SignedDownloadLink({ url, issuedAt, onRefresh, busy = false, label = "Pobierz PDF" }: {
  url: string; issuedAt: number; onRefresh: () => void; busy?: boolean; label?: string;
}) {
  const [fresh, setFresh] = useState(() => isUrlFresh(issuedAt));
  useEffect(() => {
    setFresh(isUrlFresh(issuedAt));
    const left = issuedAt + SIGNED_URL_USABLE_MS - Date.now();
    if (left <= 0) return;
    const timer = setTimeout(() => setFresh(false), left);
    return () => clearTimeout(timer);
  }, [issuedAt]);

  if (fresh) return (
    <a href={url} rel="noopener noreferrer" referrerPolicy="no-referrer" className={gold}
      onClick={(e) => { if (!isUrlFresh(issuedAt)) { e.preventDefault(); setFresh(false); } }}>{label}</a>
  );
  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-foreground/85">Link do pliku przestał działać — dla bezpieczeństwa jest ważny tylko kilka minut.</p>
      <button type="button" disabled={busy} onClick={onRefresh} className={gold}>{busy ? "Przygotowywanie…" : "Przygotuj plik ponownie"}</button>
    </div>
  );
}
