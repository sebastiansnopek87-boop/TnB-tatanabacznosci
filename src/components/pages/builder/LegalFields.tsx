import type { PageSection } from "@/lib/pages";

export function missingLegalFields(rows: PageSection[], terms: boolean): string[] {
  if(!rows.some(s=>s.id==="tnbv2p1")) return [];
  const keys = ["date","firma","adres","kontakt","reg",...(terms?["returns"]:["iod","logs","booking","signup","desc","guest","copies"])];
  return keys.flatMap(k=>{
    const row=rows.find(s=>s.id==="tnbfield"+k);
    return !row || row.hidden || !row.body.trim() || /\[Uzupełnij:|\{\{/.test(row.body)?[row?.heading||"Brakuje sekcji "+k]:[];
  });
}

export function LegalFields({rows,terms,onChange}:{rows:PageSection[];terms:boolean;onChange:(id:string,value:string)=>void}) {
  const missing=missingLegalFields(rows,terms);
  return <div className="space-y-4 text-sm">
    <p>Wpisz dane w wyróżnionych polach. Cały dokument możesz też edytować w widoku strony. Wybierz „Zapisz szkic”. Publikacja wymaga osobnego zatwierdzenia.</p>
    <p>Firma, adres i kontakt pochodzą z <a className="underline text-gold" href="/admin/ustawienia#cln" target="_blank" rel="noreferrer">ustawień platformy</a>. Ręczna zmiana wartości odłącza to pole od aktualizacji, dopóki jego treść różni się od ustawień. Po zmianie w innej karcie otwórz szkic ponownie.</p>
    {terms && <p>Porównaj sprzedawcę z danymi w koszyku. Jeśli sprzedawca i usługodawca są różni, zmień także treść § 1.</p>}
    <div role="status" className="border border-gold/50 p-3">{missing.length?"Do uzupełnienia: "+missing.join(" • "):"Pola wypełnione. Sprawdź treść przed publikacją."}</div>
    {rows.map(row=>{
      if(!row.id.startsWith("tnbfield"))return row.hidden?null:<section key={row.id}><h3 className="text-gold font-semibold">{row.heading}</h3><p className="whitespace-pre-line break-words leading-relaxed">{row.body}</p></section>;
      const empty=row.body.startsWith("[Uzupełnij:");
      return <label key={row.id} className="block border border-gold/40 p-3">
        <span className="block font-semibold text-gold">{row.heading}{row.hidden?" (odkryj sekcję w edytorze)":""}</span>
        <textarea className="mt-2 block w-full bg-background p-3 text-base border border-border" rows={2} maxLength={1000} placeholder={empty?row.body:"Wpisz treść"} value={empty?"":row.body} onChange={e=>onChange(row.id,e.target.value)} />
      </label>
    })}
  </div>
}
