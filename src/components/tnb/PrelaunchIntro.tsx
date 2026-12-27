import { useState } from "react";
import { BookOpen, Headphones, Users, MessagesSquare } from "lucide-react";
import type { Brand } from "@/hooks/use-brand-settings";
import "./launch.css";

const previews = [
  { icon: Headphones, name: "Głos TnB", title: "Kiedy ostatnio ktoś zapytał, co u Ciebie?", text: "Włącz podcast w drodze do domu. Posłuchaj, jak inni ojcowie radzą sobie z presją, o której rzadko mówią przy stole." },
  { icon: BookOpen, name: "Ojcostwo", title: "„Tato, masz chwilę?” A jeśli to ta chwila?", text: "Co powiedzieć, kiedy syn zamyka drzwi, a córka pyta o coś, na co sam nie znasz odpowiedzi? W artykułach znajdziesz historie z domu i pomysły na pierwsze zdanie." },
  { icon: MessagesSquare, name: "Rozmowy 1:1", title: "Tu możesz powiedzieć „nie daję rady”.", text: "Pół godziny ze mną na Zoomie. Bez oceniania i bez opłat. Możesz po prostu opowiedzieć, z czym dziś wracasz do domu." },
  { icon: Users, name: "Społeczność", title: "Co zostaje, kiedy zdejmujesz mundur?", text: "Po 18 latach służby sam szukałem odpowiedzi. Na spotkaniach i w rozmowach społeczności będzie miejsce też na Twoją historię, z mundurem lub bez." },
];

export function PrelaunchIntro({brand,platformName,message,logoSrc}: {
  brand: Brand | null; platformName: string; message: string; logoSrc: string;
}) {
  const [selected, choose] = useState(0);
  const item = previews[selected]!;
  return <section className="launch-story">
    <div className="launch-sign">
      <img src={logoSrc} fetchPriority="high" alt="Logo Tata Na Baczności" width={216} height={216}/>
      <div><p className="font-display">{brand?.site_name || platformName}</p>
      {brand?.show_slogan!==false && brand?.slogan && <small>{brand.slogan}</small>}
      <span>Przed premierą</span></div>
    </div>
    <h1 className="font-display">Dla wielu jesteś oparciem. <em>A Ty na kim możesz się oprzeć?</em></h1>
    <p className="launch-lead">{message || brand?.public_description || "Mam na imię Sebastian. Jestem tatą trójki dzieci. Zapraszam Cię do rozmowy o tym, co naprawdę dzieje się po powrocie do domu."}</p>
    <a className="launch-jump" href="#premiera">Chcę dostać zaproszenie ↓</a>
    <p className="launch-kicker">Wybierz, co Cię ciekawi</p>
    <div role="group" aria-label="Zajrzyj do TnB" className="launch-topics">
      {previews.map(({icon:Icon,name},i)=><button type="button" key={name} aria-pressed={selected===i} aria-controls="launch-preview" onClick={()=>choose(i)}><Icon aria-hidden size={16}/>{name}</button>)}
    </div>
    <div id="launch-preview" aria-live="polite" aria-atomic="true"><div key={selected} className="launch-excerpt"><h2 className="font-display">{item.title}</h2><p>{item.text}</p></div></div>
  </section>;
}
