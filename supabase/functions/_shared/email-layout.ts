// Shared, token-free layout for every transactional and newsletter message.
// A stable public brand endpoint serves only the currently configured logo.
export const EMAIL_SITE = "https://tatanabacznosci.pl";
export const EMAIL_BACKEND = "https://pmdfiipontreuclfumdh.supabase.co/functions/v1";
export const EMAIL_LOGO = EMAIL_BACKEND + "/tnb-brand?asset=logo";
export const EMAIL_CONTACT = "kontakt@tatanabacznosci.pl";
export const EMAIL_PRIVACY = EMAIL_SITE + "/polityka-prywatnosci";
export const EMAIL_TERMS = EMAIL_SITE + "/regulamin";

// RFC 8058 one-click unsubscribe is deliberately available only for opt-in newsletter URLs.
export function newsletterOneClickUrl(link: string | null | undefined): string | undefined {
  if (!link) return undefined;
  try {
    const url = new URL(link), token = url.searchParams.get("token");
    if (url.origin !== EMAIL_SITE || url.pathname !== "/newsletter/wypisz" || !token || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return undefined;
    return EMAIL_BACKEND + "/tnb-newsletter?one_click=" + encodeURIComponent(token);
  } catch { return undefined; }
}
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const FOOTER_COPY = "Dane osobowe przetwarzamy w celu obsługi zdarzenia, którego dotyczy ta wiadomość, np. konta, zamówienia, zgłoszenia lub subskrypcji. W sprawach danych osobowych możesz skontaktować się z nami. Na zasadach określonych w RODO przysługuje Ci m.in. prawo dostępu, sprostowania, usunięcia lub ograniczenia przetwarzania, przenoszenia danych, sprzeciwu i wycofania zgody, gdy ma zastosowanie, oraz wniesienia skargi do Prezesa UODO.";
export function emailTextFooter(text: string): string {
  return text.trimEnd() + "\n\n---\nTata Na Baczności | " + EMAIL_SITE + "\n" + FOOTER_COPY + "\nKontakt: " + EMAIL_CONTACT + "\nPolityka prywatności: " + EMAIL_PRIVACY + "\nRegulamin: " + EMAIL_TERMS;
}

export function layout(inner: string, platform = "Tata Na Baczności", subject = ""): string {
  const name = escapeHtml(platform);
  // Inline styles and table layout work even when clients remove stylesheet rules.
  // Never put credentials, recipient identifiers or tracking pixels in the layout.
  const styled = inner
    .replace(/<h1>/gi, '<h1 style="margin:0 0 20px;font-family:Georgia,Times New Roman,serif;font-size:30px;font-weight:700;line-height:1.2;color:#241c17;">')
    .replace(/<h2>/gi, '<h2 style="margin:20px 0 12px;font-size:20px;line-height:1.35;color:#241c17;">')
    .replace(/<p>/gi, '<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#302922;">')
    .replace(/<a class="btn" href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/gi,
      '<a href="$1"$2 style="display:inline-block;background-color:#754021;color:#ffffff;border:1px solid #754021;border-radius:4px;padding:15px 25px;margin:8px 0 8px;font-size:16px;line-height:1.35;font-weight:700;text-decoration:none;mso-padding-alt:0;">$3</a>')
    .replace(/<a href="([^"]*)"\s*>/gi, '<a href="$1" style="color:#754021;text-decoration:underline;font-weight:600;overflow-wrap:anywhere;">');
  const preview = inner.includes('display:none;max-height:0') || !subject ? "" :
    '<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">' + escapeHtml(subject) + '</div>';
  return `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${name}</title></head>
<body bgcolor="#eae6df" style="margin:0;padding:0;background-color:#eae6df;color:#241c17;font-family:Arial,Helvetica,sans-serif;">
${preview}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eae6df" style="background-color:#eae6df;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:620px;background-color:#ffffff;border:1px solid #d8cbb9;border-radius:8px;overflow:hidden;">
<tr><td align="center" bgcolor="#1c1713" style="padding:26px 20px 24px;background-color:#1c1713;border-top:5px solid #c18b53;">
  <img src="${EMAIL_LOGO}" width="88" height="88" alt="Logo TNB" style="display:block;width:88px;height:88px;border-radius:50%;border:0;margin:0 auto 12px;color:#ffffff;font-size:12px;">
  <p style="margin:0;color:#f8e7d0;font-family:Georgia,'Times New Roman',serif;font-size:23px;font-weight:bold;line-height:1.3;">${name}</p>
  <div style="width:42px;height:2px;background-color:#c18b53;margin:14px auto 0;font-size:1px;line-height:2px;">&nbsp;</div>
</td></tr>
<tr><td bgcolor="#ffffff" style="padding:32px 26px 20px;background-color:#ffffff;font-size:16px;line-height:1.65;color:#302922;overflow-wrap:anywhere;">
${styled}
</td></tr>
<tr><td bgcolor="#f3ede4" style="padding:22px 26px;background-color:#f3ede4;border-top:3px solid #c18b53;font-size:13px;line-height:1.6;color:#54483e;">
  <p style="margin:0 0 10px;font-weight:700;color:#241c17;">Prywatność i kontakt</p>
  <p style="margin:0 0 12px;">${FOOTER_COPY}</p>
  <p style="margin:0 0 9px;"><a href="mailto:${EMAIL_CONTACT}" style="color:#754021;text-decoration:underline;font-weight:600;">${EMAIL_CONTACT}</a></p>
  <p style="margin:0 0 12px;"><a href="${EMAIL_PRIVACY}" style="color:#754021;text-decoration:underline;">Polityka prywatności</a> &nbsp;·&nbsp; <a href="${EMAIL_TERMS}" style="color:#754021;text-decoration:underline;">Regulamin</a></p>
  <p style="margin:0;font-size:12px;color:#655548;">${name} &nbsp;·&nbsp; <a href="${EMAIL_SITE}" style="color:#754021;text-decoration:underline;">tatanabacznosci.pl</a></p>
</td></tr>
</table></td></tr></table></body></html>`;
}
