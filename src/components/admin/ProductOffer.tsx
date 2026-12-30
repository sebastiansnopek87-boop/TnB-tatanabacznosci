import type {LocationInfo} from "@/lib/api/basket";
type Props={value:LocationInfo;change:(v:LocationInfo)=>void;mode:string;setMode:(mode:string)=>void;price:string;setPrice:(v:string)=>void;digital?:boolean|undefined;legacy?:boolean|undefined;priceError?:string|undefined};
export function ProductOffer({value,change,mode,setMode,price,setPrice,digital,legacy,priceError}:Props){
  const field="mt-1 block min-h-11 w-full rounded-md border border-border bg-background px-2 text-base";
  return <div className="col-span-full grid gap-3 rounded-xl border border-gold/30 bg-gold/5 p-3 sm:grid-cols-2">
    <label>Miejsce publikacji<select className={field} value={value.sector} onChange={e=>change({...value,sector:e.target.value==="shop"?"shop":"library"})}>
      <option value="library">Biblioteka TnB</option><option value="shop">Sklep TnB</option>
    </select></label>
    <label>Sposób udostępnienia<select className={field} value={mode} onChange={e=>setMode(e.target.value)}>
      <option value="premium">Płatnie</option>{!legacy&&<option value="public">Bezpłatnie</option>}{digital&&<option value="members">Bezpłatnie dla zalogowanych</option>}
    </select></label>
    {mode==="premium"?<>
    <label>Cena w zł<input className={field+(priceError?" border-destructive":"")} required inputMode="decimal" value={price} placeholder="np. 49,99" maxLength={10} onChange={e=>setPrice(e.target.value)} aria-invalid={!!priceError} aria-describedby={priceError?"price-err":undefined}/>{priceError&&<span id="price-err" className="mt-1 block text-sm text-destructive">{priceError}</span>}</label>
    <label>Działalność<select className={field} value={value.activity} onChange={e=>change({...value,activity:e.target.value==="paid"?"paid":"business"})}>
      <option value="business">Gospodarcza</option><option value="paid">Odpłatna</option>
    </select></label></>:<p className="col-span-full text-sm text-muted-foreground">Cena produktu 0 zł · działalność nieodpłatna.{!digital&&" Koszt dostawy zależy od wybranej metody."}</p>}
  </div>
}
