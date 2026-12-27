import {useMemo,useState} from "react";
// Fold ASCII URLs and IDs at the iCalendar line boundary. Never export contact or topic.
export function CalendarFile({start,end,number,address,webinar=false}:{webinar?:boolean;start:string;end:string;number:string;address:string}) {
  const [include,setInclude] = useState(false);
  const href = useMemo(() => {
    const utc = (d:Date) => d.toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
    const now = new Date();
    const lines = [
      "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//TnB//Rozmowy 1.0//PL",
      "BEGIN:VEVENT","UID:"+number.replace(/[^A-Za-z0-9-]/g,"")+"@tatanabacznosci.pl",
      "DTSTAMP:"+utc(now),"DTSTART:"+utc(new Date(start)),"DTEND:"+utc(new Date(end)),
      "CLASS:PRIVATE",webinar?"SUMMARY:Webinar TnB":"SUMMARY:Rozmowa 1:1 z Sebastianem",
      ...(include ? ["URL:"+address,"DESCRIPTION:Prywatna rezerwacja: "+address] : []),
    ];
    for (const hours of [24,1]) {
      if (Date.parse(start)-now.getTime()>hours*3600000)
        lines.push("BEGIN:VALARM","TRIGGER:-PT"+hours+"H","ACTION:DISPLAY",webinar?"DESCRIPTION:Webinar TnB":"DESCRIPTION:Rozmowa 1:1","END:VALARM");
    }
    lines.push("END:VEVENT","END:VCALENDAR","");
    const ics=lines.map(line=>line.replace(/(.{72})(?=.)/g,"$1\r\n ")).join("\r\n");
    return "data:text/calendar;charset=utf-8,"+encodeURIComponent(ics);
  },[start,end,number,address,include,webinar]);
  return <div className="space-y-2 border-t border-border pt-3">
    <a className="inline-block rounded-md border border-gold/60 px-4 py-2 text-gold" href={href} download={webinar?"Webinar-TnB.ics":"Rozmowa-TnB.ics"}>Dodaj do kalendarza (.ics)</a>
    <label className="flex items-start gap-2 text-sm"><input className="mt-1 shrink-0" type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>Dołącz prywatny adres rezerwacji. Wybierz tylko dla swojego kalendarza.</label>
    <p className="text-xs text-muted-foreground">Plik do importu w kalendarzu Apple, Google lub Outlook. Zmiany terminu i anulowanie nie aktualizują wpisu automatycznie.</p>
  </div>;
}
