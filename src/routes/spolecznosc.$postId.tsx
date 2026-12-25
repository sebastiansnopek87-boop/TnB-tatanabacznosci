import { supabase } from "@/integrations/supabase/client";
import { ReportButton } from "@/components/community/PostCard";
import { Person } from "@/components/community/Social";
import { ThreadActions, Poll } from "@/components/community/DiscussionTools";
import { useWriteAccess } from "@/components/community/WriteAccess";
import { UserAvatar } from "@/components/account/UserAvatar";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageShell } from "@/components/tnb/PageShell";
import { GuestField, JoinDialog } from "@/components/community/JoinDialog";
import { ConfirmDelete, PostCard } from "@/components/community/PostCard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { COMMENT_MAX, createComment, deleteComment, fmtWhen, getPost, listComments, updateComment, useUid, type Comment } from "@/lib/community";

export const Route = createFileRoute("/spolecznosc/$postId")({
  head: () => ({
    meta: [
      { title: "Dyskusja — Społeczność Tata Na Baczności" },
      { name: "description", content: "Post i dyskusja w społeczności Tata Na Baczności." },
      { property: "og:title", content: "Dyskusja — Tata Na Baczności" },
      { property: "og:description", content: "Post i dyskusja w społeczności." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Thread,
});

function Thread() {
  const { postId } = Route.useParams();
  const {uid} = useUid();
  return <Discussion key={postId + uid} postId={postId} />;
}
function Discussion({postId}:{postId:string}) {
  const [reply, setReply] = useState<Comment | null>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { uid, ready } = useUid();
  const signedIn = !!uid;
  const write = useWriteAccess(uid);
  const post = useQuery({ queryKey: ["community-post", postId, uid], queryFn: () => getPost(postId, signedIn), enabled: ready });
  const comments = useInfiniteQuery({
    queryKey: ["community-comments", postId, uid],
    queryFn: ({ pageParam }) => listComments(postId, signedIn, pageParam),
    initialPageParam: 0,
    enabled: ready && !!post.data,
    getNextPageParam: (last, pages) => last.length === 30 ? pages.length : undefined,
  });
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["community-post", postId] }); qc.invalidateQueries({ queryKey: ["community-comments", postId] }); qc.invalidateQueries({ queryKey: ["community"] }); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    try { await createComment(postId, body, reply?.id ?? null); setReply(null); setBody(""); toast.success("Komentarz został dodany."); refresh(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Wystąpił błąd."); }
    finally { setBusy(false); }
  }

  const p = post.data;
  return (
    <PageShell>
      <div className="mx-auto max-w-3xl px-5 py-10 lg:py-14">
        <Link to="/spolecznosc" className="text-sm text-gold hover:underline">← Wróć do społeczności</Link>
        <div className="mt-6">
          {(!ready || post.isLoading) && <p className="text-sm text-muted-foreground">Wczytywanie…</p>}
          {post.error && <p role="alert" className="text-sm text-destructive">{(post.error as Error).message}</p>}
          {ready && !post.isLoading && !post.error && !p && <p className="text-sm text-muted-foreground">{signedIn ? "Ten post nie istnieje lub został usunięty." : "Ten wpis nie istnieje albo jest dostępny tylko dla zalogowanych członków społeczności."}</p>}
          {p && <PostCard canEdit={write.allowed} key={`${p.id}-${p.updated_at}-${p.visibility}-${p.reactions}-${p.reacted}-${p.comments}`} post={p} uid={uid} full onChanged={refresh}
            onDeleted={() => navigate({ to: "/spolecznosc", replace: true })} />}
        </div>

        {uid && p?.status==="published" && <ThreadActions id={p.id} uid={uid} />}
        {uid && p?.status==="published" && <Poll uid={uid} id={p.id} allowed={write.allowed} />}
        {p && (
          <section className="mt-10">
            <h2 className="font-display text-2xl font-semibold uppercase text-foreground">Komentarze</h2>
            <div className="mt-5 space-y-4">
              {comments.isLoading && <p className="text-sm text-muted-foreground">Wczytywanie komentarzy…</p>}
              {comments.error && <p role="alert" className="text-sm text-destructive">{(comments.error as Error).message}</p>}
              {comments.data?.pages[0]?.length === 0 && <p className="text-sm text-muted-foreground">Brak komentarzy. Bądź pierwszy.</p>}
              {comments.data?.pages.flat().map((c) => <CommentItem onReply={(mention)=>{setReply(c);if(mention)setBody(old=>("@"+c.author_name+" "+old));document.getElementById("new-comment")?.focus();}} canEdit={write.allowed && p.status==="published"} key={`${c.id}-${c.updated_at}`} c={c} uid={uid} onChanged={refresh} />)}
            </div>
            {comments.hasNextPage && <Button className="mt-4" variant="outline" disabled={comments.isFetching} onClick={() => void comments.fetchNextPage()}>Pokaż starsze komentarze</Button>}
            {!signedIn ? (
              <div className="mt-6 space-y-3">
                <label htmlFor="guest-comment" className="eyebrow text-gold">Twój komentarz</label>
                <GuestField id="guest-comment" placeholder="Zaloguj się, aby dodać komentarz…" onOpen={() => setJoin(true)} />
                <JoinDialog open={join} onOpenChange={setJoin} />
              </div>
            ) : p.status === "published" ? !write.allowed ? write.notice : (
              <form onSubmit={submit} className="mt-6 space-y-3">
                <label htmlFor="new-comment" className="eyebrow text-gold">Twój komentarz</label>
                {body.length>COMMENT_MAX && <p role="alert">Skróć komentarz do 2000 znaków.</p>}
                {reply && <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate">Odpowiadasz na komentarz użytkownika {reply.author_name} · {reply.body.slice(0,100)}</span><button type="button" className="text-gold" onClick={()=>setReply(null)}>Anuluj</button></div>}
                <Textarea id="new-comment" rows={3} maxLength={COMMENT_MAX} value={body} onChange={(e) => setBody(e.target.value)} className="bg-background/60" />
                {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
                <Button type="submit" disabled={busy || body.length>COMMENT_MAX}>{busy ? "Dodawanie…" : "Dodaj komentarz"}</Button>
              </form>
            ) : <p className="mt-6 text-sm text-muted-foreground">Post jest ukryty — komentowanie jest wyłączone.</p>}
          </section>
        )}
      </div>
    </PageShell>
  );
}

function CommentItem({ c, uid, onChanged, canEdit, onReply }: { onReply: (mention:boolean) => void; canEdit: boolean; c: Comment; uid: string | null; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>, ok: string) {
    setBusy(true);
    try { await fn(); toast.success(ok); setEditing(false); onChanged(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Wystąpił błąd."); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex gap-3 border-l border-gold/30 pl-4">
      <UserAvatar name={c.author_name} kind="comment" id={c.id} />
      <div className="min-w-0 flex-1">
        <p className="text-sm"><span className="font-medium text-foreground">{uid && c.author_id && uid!==c.author_id?<Person uid={uid} peer={c.author_id} name={c.author_name}/>:c.author_name}</span>
          <span className="ml-2 text-xs text-muted-foreground">{fmtWhen(c.created_at)}{c.updated_at !== c.created_at && " · edytowano"}</span></p>
        {c.parent && <blockquote className="my-2 border-l border-gold/40 pl-3 text-sm text-muted-foreground break-words">W odpowiedzi do {c.parent.author_name} · {c.parent.body.slice(0,140)}</blockquote>}
        {editing && canEdit ? (
          <div className="mt-2 space-y-2">
            <Textarea rows={3} maxLength={COMMENT_MAX} value={text} onChange={(e) => setText(e.target.value)} aria-label="Treść komentarza" />
            <div className="flex gap-2">
              <Button size="sm" disabled={busy} onClick={() => run(() => updateComment(c.id, text), "Zapisano komentarz.")}>Zapisz</Button>
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setText(c.body); }}>Anuluj</Button>
            </div>
          </div>
        ) : <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">{c.body}</p>}
        {canEdit && !editing && <><Button size="sm" variant="ghost" onClick={()=>onReply(false)}>Odpowiedz</Button><Button size="sm" variant="ghost" onClick={()=>onReply(true)}>@ Oznacz</Button></>}
        {uid && uid!==c.author_id && <ReportButton postId={c.post_id} reportComment={async reason=>{
          if(reason.trim().length<3)throw new Error("Podaj powód zgłoszenia (minimum 3 znaki).");
          const {error}=await supabase.rpc("social_moderate",{op:"report",args:{id:c.id,reason}});
          if(error)throw new Error("Nie udało się zgłosić komentarza.");
        }}/>}
        {!!uid && uid === c.author_id && (!editing || !canEdit) && (
          <div className="mt-1 flex gap-1">
            {canEdit && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Edytuj</Button>}
            <ConfirmDelete label="komentarz" onConfirm={() => run(() => deleteComment(c.id), "Komentarz został usunięty.")} />
          </div>
        )}
      </div>
    </div>
  );
}
