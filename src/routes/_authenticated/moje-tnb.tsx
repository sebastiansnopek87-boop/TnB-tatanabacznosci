import { BasketHistory } from "@/components/tnb/Basket";
import { PersonalCalendar } from "@/components/consult/PersonalCalendar";
import { commentAccess } from "@/lib/api/article-comment-access";
import { createFileRoute, Link, useLocation } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, FolderOpen, CalendarDays, MessageCircle, Settings, ShoppingBag, Shield } from 'lucide-react';
import { getAdminStatus } from '@/lib/api/admin';
import { PageShell } from '@/components/tnb/PageShell';
import { Button } from '@/components/ui/button';
import { MyMeetings } from '@/components/consult/MyMeetings';
import { MyEvents } from '@/components/meetings/MyEvents';
import { MyArticles, MyPurchases } from '@/components/account/MyCollections';
import { TwoFactorStatus } from '@/components/account/AccountForms';
import { UserAvatar } from '@/components/account/UserAvatar';
import { useAuth } from '@/hooks/use-auth';
import { accountName } from '@/lib/avatar-rules';

export const Route = createFileRoute('/_authenticated/moje-tnb')({
  head: () => ({ meta: [
    { title: 'Moje TNB — Tata Na Baczności' },
    { name: 'description', content: 'Twoje materiały, spotkania, rozmowy i zapisane artykuły w TNB.' },
    { property: 'og:title', content: 'Moje TNB — Tata Na Baczności' },
    { property: 'og:description', content: 'Twoja przestrzeń: materiały, spotkania i zapisane treści.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }, { name: 'robots', content: 'noindex' },
  ] }), component: MojeTnb,
});
function MojeTnb() {
  const { user } = useAuth();
  const comments = useQuery(commentAccess(user?.email_confirmed_at ? user.id : null));
  const admin = useQuery({ queryKey: ['admin-status', user?.id], queryFn: () => getAdminStatus(), enabled: !!user });
  const name = user ? accountName(user.user_metadata) : '';
  const hash=useLocation({select:l=>l.hash}).replace(/^#/,"");
  const tabs=[
    ["moj-kalendarz","Mój kalendarz",CalendarDays],
    ["moje-materialy","Moje materiały",FolderOpen],
    ["zamowienia","Zakupy i przesyłki",ShoppingBag],
    ["moje-spotkania","Spotkania",CalendarDays],
    ["moje-rozmowy","Rozmowy 1:1",MessageCircle],
    ["zapisane-artykuly","Zapisane artykuły",BookOpen]
  ] as const;
  const [section,label]=tabs.find(([id])=>id===hash)??tabs[0];
  const row="flex min-h-12 items-center gap-2 rounded-lg px-3 py-2 text-sm leading-tight transition-colors hover:bg-gold/10 focus-visible:outline-gold";
  return <PageShell>
    <div className="mx-auto max-w-[1280px] px-4 py-4 sm:px-6 lg:px-10 lg:py-7">
      <div className="mb-5 flex min-w-0 items-center gap-3">
        <UserAvatar own name={name} className="size-12 shrink-0 text-xl"/>
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-widest text-gold">Moje TnB</p>
          <h1 className="break-words font-display text-2xl sm:text-3xl">Witaj{name ? `, ${name}` : ""}</h1>
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-4 md:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <aside className="min-w-0 md:sticky md:top-28 md:max-h-[calc(100dvh-8rem)] md:overflow-y-auto">
          <nav aria-label="Moje TnB" className="grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-card p-2 sm:grid-cols-3 md:grid-cols-1">
            {tabs.map(([id,text,Icon])=><Link key={id} to="/moje-tnb" hash={id} hashScrollIntoView={false} resetScroll={false}
              aria-current={section===id?"page":undefined} className={row+(section===id?" bg-gold/10 font-semibold text-gold ring-1 ring-inset ring-gold/40":" text-muted-foreground")}>
              <Icon className="size-4 shrink-0"/>{text}
            </Link>)}
            <Link className={row} to="/ustawienia-konta"><Settings className="size-4 shrink-0"/>Ustawienia konta</Link>
            {admin.data?.isAdmin&&<Link className={row+" text-gold"} to="/admin"><Shield className="size-4 shrink-0"/>Panel administracyjny</Link>}
          </nav>
        </aside>
        <div className="min-w-0 space-y-4" aria-label={label}>
          {section!=="moj-kalendarz"&&<h2 className="font-display text-2xl">{label}</h2>}
          {user&&<TwoFactorStatus user={user} />}
          {user&&<>
            {section==="moj-kalendarz"&&<div className="[&>section]:mt-0"><PersonalCalendar key={user.id} uid={user.id}/></div>}
            {section==="moje-materialy"&&<MyPurchases/>}
            {section==="zamowienia"&&<BasketHistory/>}
            {section==="moje-spotkania"&&<MyEvents uid={user.id}/>}
            {section==="moje-rozmowy"&&<MyMeetings uid={user.id}/>}
            {section==="zapisane-artykuly"&&<MyArticles uid={user.id}/>}
          </>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button asChild variant="outline"><Link to="/biblioteka">Biblioteka</Link></Button>
            <Button asChild variant="outline"><Link to="/sklep">Sklep TnB</Link></Button>
            <Button asChild variant="outline"><Link to="/spotkania/rozmowa-1-1">Umów rozmowę</Link></Button>
          </div>
          {section==="moj-kalendarz"&&comments.data?.confirmed&&(!comments.data.profile_complete||!comments.data.signed||!comments.data.approved)&&
            <p className="text-sm text-muted-foreground">{!comments.data.approved&&"Komentowanie wymaga zgody administratora. "}
            {(!comments.data.profile_complete||!comments.data.signed)&&<Link to="/ustawienia-konta" className="text-gold underline">Uzupełnij dane i wybierz podpis</Link>}</p>}
        </div>
      </div>
    </div>
  </PageShell>;
}
