import { brandSrc, useBrand } from "@/hooks/use-brand-settings";
export function LoadingMark({floating=false}:{floating?:boolean}){
  const logo=brandSrc(useBrand()?.logo);
  return <div role="status" aria-label="Wczytywanie TnB" className={floating?"tnb-wait tnb-floating":"tnb-wait"}>
    {logo?<img alt="" src={logo} width={88} height={88} />:<span className="font-display">TnB</span>}
  </div>;
}
