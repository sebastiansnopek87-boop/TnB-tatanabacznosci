import type { Brand } from "@/hooks/use-brand-settings";
export function PrelaunchIntro({brand,platformName,message,logoSrc}: {
  brand: Brand | null; platformName: string; message: string; logoSrc: string;
}) {
  return (
        <section className="min-w-0 max-w-2xl break-words">
          <div className="flex items-center gap-4">
            <img src={logoSrc} alt="Logo Tata Na Baczności" className="h-20 w-20 object-contain sm:h-24 sm:w-24" />
            <div>
              <p className="font-display text-lg font-semibold uppercase tracking-[0.12em] text-[#c49a61] sm:text-2xl">{brand?.site_name || platformName}</p>
              {brand?.show_slogan !== false && brand?.slogan && <p className="mt-1 text-xs uppercase tracking-[0.16em] text-[#c5b9a5]">{brand.slogan}</p>}
            </div>
          </div>
          <p className="mt-16 text-xs font-semibold uppercase tracking-[0.28em] text-[#c49a61]">Przedpremiera · {brand?.site_name || platformName}</p>
          <h1 className="mt-5 max-w-xl font-display text-5xl font-semibold uppercase leading-[0.98] tracking-[0.015em] sm:text-7xl">
            {brand?.public_title || <>Tu powstaje <span className="text-[#c49a61]">coś ważnego.</span></>}
          </h1>
          <p className="mt-8 max-w-xl whitespace-pre-line text-base leading-8 text-[#d1c9bb] sm:text-lg">
            {message || brand?.public_description || "Pracujemy nad miejscem, w którym będzie można znaleźć prawdziwe rozmowy o ojcostwie, rodzinie, odpowiedzialności i życiu. Jeszcze chwila cierpliwości."}
          </p>
          <div className="mt-10 flex items-center gap-3 text-sm text-[#c49a61]">
            <span className="h-px w-12 bg-[#a77d49]" />
            <span className="uppercase tracking-[0.18em]">Pracujemy nad uruchomieniem</span>
          </div>
        </section>
  );
}
