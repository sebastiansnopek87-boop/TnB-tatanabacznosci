#!/usr/bin/env node
// Fails when a test file exists in the repository but no CI command runs it,
// so a green run cannot hide tests that were never executed.
//   - src/ and scripts/ tests must be listed in a Vitest config used by `bun run test`
//   - supabase/functions tests must be named in a `deno test` command of ci.yml
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (dir) => readdirSync(dir).flatMap((name) => {
  if (name === "node_modules" || name === "dist" || name.startsWith(".")) return [];
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});
const isTest = (path) => /\.test\.(ts|tsx|mjs|js)$/.test(path);

const testScript = JSON.parse(readFileSync("package.json", "utf8")).scripts?.test ?? "";
const configs = [...testScript.matchAll(/--config (\S+)/g)].map((m) => m[1]);
const toRegExp = (glob) => new RegExp("^" + glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "(?:.*/)?").replace(/\*/g, "[^/]*") + "$");
const problems = [];
const included = configs.flatMap((config) => {
  const list = readFileSync(config, "utf8").match(/include:\s*\[([\s\S]*?)\]/)?.[1] ?? "";
  return [...list.matchAll(/"([^"]+)"/g)].map((m) => {
    // A listed file that does not exist is skipped silently by Vitest; report it instead.
    if (!m[1].includes("*") && !existsSync(m[1])) problems.push(`${config}: lists ${m[1]}, which does not exist`);
    return toRegExp(m[1]);
  });
});
const ci = readFileSync(".github/workflows/ci.yml", "utf8");
const denoCommands = ci.split("\n").filter((line) => /\bdeno test\b/.test(line)).join("\n");

if (configs.length === 0) problems.push("package.json: the test script names no Vitest config");
const vitestFiles = [...walk("src"), ...walk("scripts")].filter(isTest);
for (const file of vitestFiles) if (!included.some((re) => re.test(file))) problems.push(`${file}: not included in any Vitest config run by \`bun run test\``);
const denoFiles = walk("supabase/functions").filter(isTest);
for (const file of denoFiles) if (!denoCommands.includes(file)) problems.push(`${file}: no \`deno test\` command in ci.yml runs it`);

if (problems.length) {
  console.error(`FAIL: ${problems.length} problem(s) with how CI runs the test files:`);
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log(`OK: ${vitestFiles.length} Vitest files and ${denoFiles.length} Deno test files are all run by CI commands.`);
