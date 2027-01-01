import { AlertTriangle, ArrowRight, Printer } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { getLegalPage, type LegalPage } from "@/config/site-settings";
import { LEGAL_KEYS, legalReady } from "@/lib/legal-pages";
import { SYSTEM_PAGES, pageImageUrl, type PublicPage } from "@/lib/pages";
import { usePlatformSettings } from "@/hooks/use-platform-settings";
import { PageSections } from "@/components/pages/PageView";
import { PageHeading } from "./PageShell";
import { CookieSettings } from "./CookieConsent";
import "./legal-document.css";

type TocEntry = { id: string; label: string };

function sectionAnchor(id: string): string {
  return "legal-section-" + Array.from(id).map((c) => c.charCodeAt(0).toString(16)).join("-");
}

function validDate(iso: string | null | undefined): { label: string; iso: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return {
    label: new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(d),
    iso,
  };
}

export function LegalDocumentView({ slug, page }: { slug: LegalPage["slug"]; page?: PublicPage | null | undefined }) {
  const p = getLegalPage(slug);
  const ready = !!page && legalReady(slug, page);
  const { data: ps } = usePlatformSettings();

  const visibleSections = page ? page.sections.filter((s) => !s.hidden) : [];
  const entries: TocEntry[] = visibleSections
    .filter((s) => s.heading.trim())
    .map((s) => ({ id: sectionAnchor(s.id), label: s.heading.trim() }));
  const showToc = ready && entries.length >= 3;

  const companyFields = [
    ps?.company_legal_name, ps?.company_legal_form, ps?.company_nip, ps?.company_regon,
    ps?.company_krs, ps?.company_address_street, ps?.company_address_postal,
    ps?.company_address_city, ps?.company_address_country,
    ps?.contact_email, ps?.contact_phone,
  ];
  const hasOperator = companyFields.some((v) => v && v.trim());

  const date = validDate(page?.published_at);

  const docs = LEGAL_KEYS.map((key) => ({
    key,
    label: SYSTEM_PAGES[key]?.label ?? key,
    path: SYSTEM_PAGES[key]?.path ?? `/${key}`,
    current: key === slug,
  }));

  return (
    <article className="legal-doc">
      <header className="legal-doc-header">
        <PageHeading eyebrow="Informacje" title={page?.title.trim() || p.title} intro={page?.intro || p.description} />
        {ready && (
          <div className="legal-meta">
            {date && (
              <time dateTime={date.iso} className="legal-meta-date">Data publikacji: {date.label}</time>
            )}
            <button type="button" className="legal-print-btn" onClick={() => window.print()}>
              <Printer className="h-4 w-4" strokeWidth={1.5} />
              Drukuj lub zapisz PDF
            </button>
          </div>
        )}
      </header>

      <div className="legal-doc-pad">
        {!ready && (
          <div role="alert" className="legal-alert">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} />
            <div>
              <p className="legal-alert-title">Treść wymaga uzupełnienia</p>
              <p className="legal-alert-body">
                Ten dokument nie został jeszcze dodany ani zatwierdzony. Przed publikacją serwisu treść musi zostać
                uzupełniona i zweryfikowana.
              </p>
            </div>
          </div>
        )}

        {slug === "polityka-cookies" && (
          <div className="legal-cookie-settings">
            <CookieSettings>Zmień ustawienia cookies</CookieSettings>
          </div>
        )}

        {page && visibleSections.length > 0 && (
          <div className={showToc ? "legal-doc-body legal-has-toc" : "legal-doc-body"}>
            {showToc && (
              <>
                <nav aria-label="Spis treści" className="legal-toc legal-toc-desktop">
                  <p className="legal-toc-title">Spis treści</p>
                  <ul>
                    {entries.map((e) => (
                      <li key={e.id}>
                        <a href={`#${e.id}`}>{e.label}</a>
                      </li>
                    ))}
                    {hasOperator && (
                      <li>
                        <a href="#legal-operator">Dane operatora TnB</a>
                      </li>
                    )}
                  </ul>
                </nav>
                <details className="legal-toc legal-toc-mobile">
                  <summary>
                    <span>Spis treści</span>
                    <span className="legal-toc-chevron" aria-hidden="true">▾</span>
                  </summary>
                  <ul>
                    {entries.map((e) => (
                      <li key={e.id}>
                        <a href={`#${e.id}`}>{e.label}</a>
                      </li>
                    ))}
                    {hasOperator && (
                      <li>
                        <a href="#legal-operator">Dane operatora TnB</a>
                      </li>
                    )}
                  </ul>
                </details>
              </>
            )}

            <div className="legal-doc-content">
              {visibleSections.map((section) => (
                <div key={section.id} id={sectionAnchor(section.id)} className="legal-section">
                  <PageSections sections={[section]} imageSrc={(file) => pageImageUrl(page!.id, file)} />
                </div>
              ))}

              {hasOperator && (
                <div id="legal-operator" className="legal-operator">
                  <h2 className="legal-operator-title">Dane operatora TnB</h2>
                  <dl className="legal-operator-dl">
                    {ps?.company_legal_name && (
                      <div className="legal-operator-row">
                        <dt>Firma</dt>
                        <dd>{ps.company_legal_name}</dd>
                      </div>
                    )}
                    {ps?.company_legal_form && (
                      <div className="legal-operator-row">
                        <dt>Forma prawna</dt>
                        <dd>{ps.company_legal_form}</dd>
                      </div>
                    )}
                    {ps?.company_nip && (
                      <div className="legal-operator-row">
                        <dt>NIP</dt>
                        <dd>{ps.company_nip}</dd>
                      </div>
                    )}
                    {ps?.company_regon && (
                      <div className="legal-operator-row">
                        <dt>REGON</dt>
                        <dd>{ps.company_regon}</dd>
                      </div>
                    )}
                    {ps?.company_krs && (
                      <div className="legal-operator-row">
                        <dt>KRS</dt>
                        <dd>{ps.company_krs}</dd>
                      </div>
                    )}
                    {(ps?.company_address_street || ps?.company_address_postal || ps?.company_address_city || ps?.company_address_country) && (
                      <div className="legal-operator-row">
                        <dt>Adres</dt>
                        <dd>{[ps?.company_address_street, [ps?.company_address_postal, ps?.company_address_city].filter(Boolean).join(" "), ps?.company_address_country].filter(Boolean).join(", ")}</dd>
                      </div>
                    )}
                    {ps?.contact_email && (
                      <div className="legal-operator-row">
                        <dt>E-mail</dt>
                        <dd><a href={`mailto:${ps.contact_email}`}>{ps.contact_email}</a></dd>
                      </div>
                    )}
                    {ps?.contact_phone && (
                      <div className="legal-operator-row">
                        <dt>Telefon</dt>
                        <dd>{ps.contact_phone}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <nav aria-label="Dokumenty prawne" className="legal-doc-nav">
        <p className="eyebrow text-gold legal-doc-nav-eyebrow">Dokumenty</p>
        <ul>
          {docs.map((doc) => (
            <li key={doc.key}>
              {doc.current ? (
                <span className="legal-doc-nav-item legal-doc-nav-current" aria-current="page">
                  <span className="legal-doc-nav-label">{doc.label}</span>
                  <span className="legal-doc-nav-badge">Czytasz teraz</span>
                </span>
              ) : (
                <Link to={doc.path} className="legal-doc-nav-item">
                  <span className="legal-doc-nav-label">{doc.label}</span>
                  <ArrowRight className="h-5 w-5" strokeWidth={1.5} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </article>
  );
}
