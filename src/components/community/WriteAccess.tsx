import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { commentAccess } from "@/lib/api/article-comment-access";

export function useWriteAccess(uid: string | null) {
  const access = useQuery({ ...commentAccess(uid), retry: 1 });
  const a = access.data;
  const message = access.isError ? "Nie udało się sprawdzić uprawnień."
    : !a ? "Sprawdzam dostęp do publikacji…"
    : !a.confirmed ? "Sprawdź, czy konto jest aktywne i adres e-mail został potwierdzony."
    : !a.profile_complete ? "Uzupełnij imię i nazwisko w profilu. Nadal możesz podpisywać się nickiem."
    : !a.signed ? "Uzupełnij podpis w profilu."
    : !a.approved ? "Możesz czytać dyskusje. Publikowanie wpisów i komentarzy wymaga zgody administratora."
    : null;
  return { allowed: !!uid && !message, notice: message && (
    <div role="status" tabIndex={-1} id="write-access" className="mt-6 space-y-3 text-sm leading-relaxed">
      <p>{message}</p>
      {a && (!a.profile_complete || !a.signed || !a.confirmed) &&
        <Link className="mr-4 text-gold underline" to="/ustawienia-konta">Przejdź do ustawień konta</Link>}
      {(access.isError || a) && <button type="button" className="text-gold underline" disabled={access.isFetching}
        onClick={() => void access.refetch()}>Sprawdź ponownie</button>}
    </div>
  ) };
}
