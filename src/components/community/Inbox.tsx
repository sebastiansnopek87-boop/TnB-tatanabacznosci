import { Reminders, useNotices } from "./Reminders";
import { alerts } from "@/lib/api/alerts";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function Inbox({ uid }: { uid: string }) {
  const [open, setOpen] = useState(() => location.hash === "#powiadomienia");
  const qc = useQueryClient();
  const key = ["inbox", uid];
  const list = useQuery({
    queryKey: key,
    staleTime: 30000,
    refetchInterval: 60000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("community_alerts");
      if (error) throw error;
      return data;
    },
  });
  const notices = useNotices(uid);
  const unread = Number(list.data?.[0]?.total ?? 0) + (notices.data?.unread ?? 0);
  const settings = useQuery({
    queryKey: ["notice-settings", uid],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("community_preferences").select("in_app,email").eq(
        "user_id",
        uid,
      ).maybeSingle();
      if (error) throw error;
      return data ?? { in_app: true, email: false };
    },
  });
  const change = useMutation({
    mutationFn: async (next: { in_app: boolean; email: boolean }) => {
      const { error } = await supabase.from("community_preferences").upsert(next, { onConflict: "user_id" });
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      qc.setQueryData(["notice-settings", uid], next);
      toast.success("Zapisano ustawienia powiadomień.");
    },
    onError: () => toast.error("Nie udało się zmienić ustawień."),
  });
  const read = useMutation({
    mutationFn: async (id: string | null) => {
      if (!id && notices.data?.unread) {
        await alerts("read", { id: null });
        void qc.invalidateQueries({ queryKey: ["alerts", uid] });
      }
      let q = supabase.from("community_inbox").update({ seen: true }).eq("user_id", uid).eq("seen", false);
      if (id) q = q.eq("comment_id", id);
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: () => toast.error("Nie udało się oznaczyć jako przeczytane."),
  });
  const prefs = settings.data;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          void list.refetch();
          void notices.refetch();
        }
      }}
    >
      <DialogTrigger
        aria-label={"Powiadomienia, nieprzeczytane: " + unread}
        className="relative grid size-9 place-items-center text-gold"
      >
        <Bell size={20} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-5 h-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ring-2 ring-background">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto overscroll-contain sm:max-w-[620px] gap-3 p-4 sm:p-6">
        <DialogTitle className="font-display text-2xl">Powiadomienia</DialogTitle>
        <DialogDescription>
          {unread ? "Nieprzeczytane wiadomości · " + unread : "Wszystkie wiadomości przeczytane"}
        </DialogDescription>
        {list.isError
          ? <button onClick={() => void list.refetch()}>Ponów pobieranie</button>
          : list.isLoading
          ? <p>Wczytywanie…</p>
          : null}
        {unread > 0 && (
          <button
            className="text-left text-sm text-gold underline"
            disabled={read.isPending}
            onClick={() => read.mutate(null)}
          >
            Oznacz wszystkie jako przeczytane
          </button>
        )}
        <Reminders uid={uid} compact onClose={() => setOpen(false)} />
        {!!list.data?.length && <h3 className="font-display text-xl">Społeczność</h3>}
        {list.data?.map((item) => (
          <Link
            className="border-b border-border py-2 text-sm break-words"
            key={item.comment_id}
            to="/spolecznosc/$postId"
            params={{ postId: item.post_id }}
            onClick={() => {
              if (!item.seen) read.mutate(item.comment_id);
              setOpen(false);
            }}
          >
            {!item.seen && <strong className="text-gold">Nowe ·</strong>}
            {item.author_name} dodaje komentarz. Otwórz rozmowę
          </Link>
        ))}
        <details open>
          <summary className="cursor-pointer py-2 text-sm text-gold">Ustawienia komentarzy</summary>
          <fieldset className="space-y-3 border-t border-border pt-3" disabled={change.isPending}>
            <legend className="text-sm font-semibold">Komentarze społeczności</legend>
            {settings.isError && (
              <button onClick={() => void settings.refetch()}>
                Ponów pobieranie ustawień
              </button>
            )}
            {prefs && (
              <>
                <label className="block">
                  <input
                    type="checkbox"
                    checked={prefs.in_app}
                    onChange={(event) => change.mutate({ ...prefs, in_app: event.target.checked })}
                  />{" "}
                  W aplikacji
                </label>
                <label className="block">
                  <input
                    type="checkbox"
                    checked={prefs.email}
                    onChange={(event) => change.mutate({ ...prefs, email: event.target.checked })}
                  />{" "}
                  E-mailem o nowych komentarzach
                </label>
              </>
            )}
          </fieldset>
        </details>
      </DialogContent>
    </Dialog>
  );
}
