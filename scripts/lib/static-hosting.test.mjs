import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkHtaccess, checkIndexHtml, localReferences } from "./static-hosting.mjs";

const htaccess = readFileSync(new URL("../../public/.htaccess", import.meta.url), "utf8");

describe("public/.htaccess", () => {
  it("satisfies every hosting rule", () => {
    expect(checkHtaccess(htaccess)).toEqual([]);
  });

  it("reports a missing SPA fallback", () => {
    const broken = htaccess.replace("RewriteRule . /index.html [L]", "");
    expect(checkHtaccess(broken).join("\n")).toContain("fallback tras SPA");
  });

  it("reports a missing 404 rule for build files", () => {
    const broken = htaccess.replace("RewriteRule ^assets/ - [R=404,L]", "");
    expect(checkHtaccess(broken).join("\n")).toContain("prawdziwe 404");
  });

  it("ignores rules that are only commented out", () => {
    const broken = htaccess.replace("RewriteRule . /index.html [L]", "# RewriteRule . /index.html [L]");
    expect(checkHtaccess(broken).length).toBeGreaterThan(0);
  });

  it("requires the 404 rule before the fallback and guarded by !-f", () => {
    const moved = htaccess.replace("RewriteCond %{REQUEST_FILENAME} !-f\nRewriteRule ^assets/ - [R=404,L]\n", "") + "\nRewriteRule ^assets/ - [R=404,L]\n";
    const problems = checkHtaccess(moved).join("\n");
    expect(problems).toContain("przed fallbackiem");
    expect(problems).toContain("!-f");
  });
});

describe("index.html references", () => {
  const html = '<link rel="icon" href="/favicon.png"><link href="https://fonts.googleapis.com/css2?family=X" rel="stylesheet"><div id="root"></div><script type="module" src="/assets/index-abc.js"></script><a href="/kontakt">x</a>';

  it("lists only local files", () => {
    expect(localReferences(html).sort()).toEqual(["assets/index-abc.js", "favicon.png"]);
  });

  it("passes when every referenced file exists", () => {
    expect(checkIndexHtml(html, () => true)).toEqual([]);
  });

  it("fails on a missing file, a Lovable-only path and a missing root", () => {
    expect(checkIndexHtml(html, (ref) => ref !== "favicon.png")).toEqual(["index.html wskazuje nieistniejący plik: /favicon.png"]);
    expect(checkIndexHtml(html + '<img src="/__l5e/assets-v1/x/logo.png">', () => true).join("\n")).toContain("/__l5e/");
    expect(checkIndexHtml(html.replace('id="root"', ""), () => true).join("\n")).toContain('id="root"');
  });
});
