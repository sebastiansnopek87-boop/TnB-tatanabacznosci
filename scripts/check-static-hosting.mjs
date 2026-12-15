import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkHtaccess, checkIndexHtml } from "./lib/static-hosting.mjs";

const dir = process.argv[2] ?? "dist";
const problems = [];
for (const file of [".htaccess", "index.html"]) {
  if (!existsSync(join(dir, file))) problems.push("brak pliku " + join(dir, file));
}
if (!problems.length) {
  problems.push(...checkHtaccess(readFileSync(join(dir, ".htaccess"), "utf8")));
  problems.push(...checkIndexHtml(readFileSync(join(dir, "index.html"), "utf8"), (ref) => existsSync(join(dir, ref))));
}
if (problems.length) {
  console.error("Static hosting check failed for " + dir + ":");
  for (const problem of problems) console.error(" - " + problem);
  process.exit(1);
}
console.log("OK: " + dir + " — .htaccess rules and every local file referenced by index.html are in place.");
