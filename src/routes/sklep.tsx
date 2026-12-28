import {createFileRoute} from "@tanstack/react-router";
import {PageShell,PageHeading} from "@/components/tnb/PageShell";
import {ExtraProducts} from "@/components/tnb/Basket";
export const Route=createFileRoute("/sklep")({component:Shop});
function Shop(){return <PageShell><PageHeading eyebrow="Tata na Baczności" title="Sklep TnB" intro="Gadżety i dodatki na co dzień."/><div className="mx-auto max-w-6xl px-5 py-6"><ExtraProducts shop digitalOnly={false}/><a href="/biblioteka" className="text-gold underline">Książki i poradniki w Bibliotece →</a></div></PageShell>}
