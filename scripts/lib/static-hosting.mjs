// Static checks for the files uploaded to the Apache/LiteSpeed host. They run
// against the built output and need no server.

const REQUIRED_HTACCESS = [
  ["RewriteEngine On", "włączony mod_rewrite"],
  ["RewriteRule . /index.html [L]", "fallback tras SPA do index.html"],
  ["RewriteRule ^index\\.html$ - [L]", "ochrona przed pętlą fallbacku"],
  ["RewriteRule ^assets/ - [R=404,L]", "prawdziwe 404 dla brakujących plików /assets/"],
  ["RewriteRule ^api/public/instagram/callback/?$", "przekazanie callbacku Instagrama"],
  ['Header set Cache-Control "no-cache"', "rewalidacja index.html"],
  ["immutable", "długi cache plików z odciskiem"],
];

export function checkHtaccess(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const problems = [];
  for (const [needle, label] of REQUIRED_HTACCESS) {
    if (!lines.some((line) => line.includes(needle))) problems.push("brak reguły: " + label + " (" + needle + ")");
  }
  const notFound = lines.findIndex((line) => line.includes("RewriteRule ^assets/ - [R=404,L]"));
  const fallback = lines.findIndex((line) => line.includes("RewriteRule . /index.html [L]"));
  if (notFound !== -1 && fallback !== -1 && notFound > fallback) problems.push("reguła 404 dla /assets/ musi stać przed fallbackiem SPA");
  if (notFound > 0 && !/^RewriteCond %\{REQUEST_FILENAME\} !-f$/.test(lines[notFound - 1])) {
    problems.push("reguła 404 dla /assets/ musi być poprzedzona warunkiem !-f");
  }
  return problems;
}

// Local files the shell loads; external URLs and data URIs are ignored.
export function localReferences(html) {
  const refs = new Set();
  for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
    const url = match[1];
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) continue;
    const path = url.split(/[?#]/)[0].replace(/^\.?\//, "");
    if (path && /\.[a-z0-9]+$/i.test(path)) refs.add(path);
  }
  return [...refs];
}

export function checkIndexHtml(html, fileExists) {
  const problems = [];
  if (!html.includes('id="root"')) problems.push('index.html nie zawiera elementu id="root"');
  if (html.includes("/__l5e/")) problems.push("index.html odwołuje się do /__l5e/ (działa tylko na hostingu Lovable)");
  const refs = localReferences(html);
  if (!refs.some((ref) => /^assets\/.+\.js$/.test(ref))) problems.push("index.html nie ładuje skryptu z /assets/");
  for (const ref of refs) if (!fileExists(ref)) problems.push("index.html wskazuje nieistniejący plik: /" + ref);
  return problems;
}
