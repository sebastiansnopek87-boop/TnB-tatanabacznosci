import { LegalReader } from "../LegalReader";
import type { PageSection } from "@/lib/pages";

export function missingLegalFields(rows: PageSection[], terms: boolean): string[] {
  if(!rows.some(s=>s.id==="tnbv2p1")) return [];
  const keys = ["date","firma","adres","kontakt","reg",...(terms?["returns"]:["iod","logs","booking","signup","desc","guest","copies"])];
  return keys.flatMap(k=>{
    const row=rows.find(s=>s.id==="tnbfield"+k);
    return !row || row.hidden || !row.body.trim() || /\[Uzupełnij:|\{\{/.test(row.body)?[row?.heading||"Brakuje sekcji "+k]:[];
  });
}

export function LegalFields({title,intro,rows,terms,imageSrc,onChange}:{title:string;intro:string;rows:PageSection[];terms:boolean;imageSrc:(file:string)=>string|undefined;onChange:(id:string,value:string)=>void}) {
  const missing=missingLegalFields(rows,terms);
  return <>
    <p className="my-3 text-sm">Wpisz dane bezpośrednio w dokumencie. Puste pola będą widoczne jako kreska. Zapis szkicu pozostawia obecną wersję na stronie.</p>
    <div role="status" className="text-sm text-gold">{missing.length?"Puste lub ukryte pola: "+missing.join(" • "):"Pola wypełnione. Sprawdź treść przed publikacją."}</div>
    <LegalReader title={title} intro={intro} rows={rows} imageSrc={imageSrc} editField={onChange}/>
  </>;
}
