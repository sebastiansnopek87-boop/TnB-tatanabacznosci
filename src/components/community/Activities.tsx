import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery,useMutation,useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const tasks=[
"Odłóż telefon na kwadrans. Pozwól dziecku wybrać, co razem zrobicie.",
"Zapytaj, co dziś było najtrudniejsze. Wysłuchaj bez podpowiadania rozwiązań.",
"Opowiedz o jednej swojej wpadce z dzieciństwa.",
"Przygotujcie wspólnie prosty posiłek.",
"Powiedz dziecku, jaki jego wysiłek dziś zauważyłeś.",
"Idźcie na spacer trasą wybraną przez dziecko.",
"Zapytaj, którą chwilę z tego tygodnia warto powtórzyć.",
"Poproś, żeby dziecko nauczyło Cię czegoś, co lubi.",
"Zostaw krótką wiadomość z konkretnym podziękowaniem.",
"Obejrzyjcie stare zdjęcie i opowiedzcie, co zapamiętaliście.",
"Znajdź jedną obietnicę do spełnienia i dotrzymaj jej.",
"Zapytaj, w czym możesz pomóc, a co dziecko chce zrobić samo.",
"Posłuchajcie razem wybranego przez dziecko utworu.",
"Wybierzcie stały termin na wspólną chwilę w przyszłym tygodniu.",
"Powiedz, czego sam uczysz się jako tata.",
"Zagrajcie w grę według zasad dziecka.",
"Zapytaj, co w domu można by uprościć.",
"Napraw coś wspólnie albo pokaż, jak o to dbasz.",
"Zaproponuj dziecku czas sam na sam. Uszanuj jego odpowiedź.",
"Porozmawiajcie o kimś, komu możecie pomóc.",
"Wspólnie wybierzcie i wykonajcie drobny dobry gest.",
"Podziel się wspomnieniem o ważnej dla Ciebie osobie.",
"Zapytaj, kiedy dziecko czuje się przez Ciebie słuchane.",
"Zróbcie coś razem bez oceniania wyniku.",
"Opowiedz, co pomaga Ci ochłonąć po trudnym dniu.",
"Daj dziecku podjąć jedną decyzję dotyczącą wspólnego dnia.",
"Zapytaj, o czym chciałoby dowiedzieć się więcej. Poszukajcie odpowiedzi.",
"Podziękuj za drobiazg, który zwykle umyka Twojej uwadze.",
"Wróćcie do ulubionej chwili z ostatnich tygodni.",
"Ustalcie, jaki wspólny zwyczaj chcecie zachować na kolejny miesiąc."
];
const labels={initiative:"Inicjatywa",event:"Wydarzenie",talk:"Temat rozmowy",challenge:"Wyzwanie"};
type Activity={id:string;title:string;description:string;category:keyof typeof labels;starts:string;progress:number|null;participants:number};
async function call(op:string,args:Record<string,string|number>={}){
 const {data,error}=await supabase.rpc("social_activity",{op,args});
 if(error) throw error;
 return data as unknown as {admin:boolean;items:Activity[]};
}
export function Activities({uid,discuss}:{uid:string;discuss:(topic:string)=>void}){
 const qc=useQueryClient();
 const [open,setOpen]=useState(false);
 const key=["activities",uid];
 const list=useQuery({queryKey:key,queryFn:()=>call("list"),enabled:open});
 const save=useMutation({mutationFn:({op,...args}:{op:string;id?:string;step?:number;category?:string;description?:string;title?:string;starts?:string})=>call(op,args),
 onSettled:()=>qc.invalidateQueries({queryKey:key}),onError:()=>toast.error("Nie udało się zapisać zmiany. Sprawdź aktualny stan.")});
 return <details onToggle={event=>setOpen(event.currentTarget.open)} className="my-4 border-b border-border py-3"><summary className="cursor-pointer text-gold">Wyzwania i wydarzenia</summary>
 <Link to="/spotkania" className="my-3 inline-block underline">Spotkania i zapisy na żywo</Link>
 {list.isLoading && <p>Wczytywanie…</p>}
 {list.isError && <button onClick={()=>void list.refetch()}>Spróbuj ponownie</button>}
 {list.data?.admin && <form className="grid gap-3" onSubmit={event=>{event.preventDefault();const form=event.currentTarget;const data=new FormData(form);save.mutate({op:"create",category:String(data.get("category")),title:String(data.get("title")),description:String(data.get("description")),starts:String(data.get("starts"))},{onSuccess:()=>form.reset()});}}>
 <select className="bg-background p-2" aria-label="Rodzaj ogłoszenia" name="category"><option value="initiative">Inicjatywa</option><option value="event">Wydarzenie</option><option value="talk">Temat rozmowy</option></select>
 <input className="bg-background p-2" name="title" placeholder="Tytuł" aria-label="Tytuł" required minLength={3} maxLength={100}/>
 <textarea className="bg-background p-2" name="description" placeholder="Opis, godzina i miejsce" aria-label="Opis" minLength={5} maxLength={600} required/>
 <label>Data rozpoczęcia <input className="bg-background p-2" type="date" name="starts" required/></label>
 <Button disabled={save.isPending}>Opublikuj ogłoszenie</Button></form>}
 {list.data?.items.map(item=><section key={item.id} className="my-4 space-y-3 border-l-2 border-gold/50 pl-4 break-words">
 <p className="text-sm text-gold">{labels[item.category]} {item.category!=="challenge" && new Date(item.starts+"T12:00:00").toLocaleDateString("pl-PL")} · Uczestnicy {item.participants}</p>
 <h3 className="font-display text-2xl">{item.title}</h3><p className="whitespace-pre-wrap">{item.description}</p>
 {item.category==="challenge" && item.progress!==null && <>
 <progress className="w-full accent-amber-500" aria-label="Postęp wyzwania" max={30} value={item.progress}/>
 <p>Wykonano {item.progress} z 30</p><p>{tasks[item.progress]??"Wyzwanie ukończone. Który zwyczaj zostaje z Wami?"}</p>
 {item.progress<30 && <Button disabled={save.isPending} onClick={()=>save.mutate({op:"progress",id:item.id,step:item.progress??0})}>Zadanie wykonane</Button>}</>}
 <div className="flex flex-wrap gap-2">{(item.progress===null||item.category!=="challenge")&&<Button disabled={save.isPending} onClick={()=>save.mutate({op:item.progress===null?"join":"leave",id:item.id})}>{item.progress!==null?"Zrezygnuj":item.category==="challenge"?"Rozpocznij wyzwanie":"Dołącz"}</Button>}
 <Button variant="outline" onClick={()=>discuss(item.title)}>Rozpocznij dyskusję</Button>
 {list.data.admin&&item.category!=="challenge"&&<Button disabled={save.isPending} variant="ghost" onClick={()=>{if(window.confirm("Zarchiwizować ogłoszenie dla wszystkich?"))save.mutate({op:"archive",id:item.id});}}>Archiwizuj</Button>}</div>
 </section>)}</details>;
}
