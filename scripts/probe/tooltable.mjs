#!/usr/bin/env node
/** Turn probe logs into the tool table of docs/ACTION_PLAN.md §9.
 *
 *   node scripts/probe/tooltable.mjs probe.jsonl [more.jsonl ...] > table.md
 *
 * Every registered tool gets a row: ✅ worked, ⚠️ worked only some of the time, ❌ failed (known bugs marked),
 * — not tested. Calls rejected by the MCP layer for bad arguments (-32602) are the probe's mistakes, not the tool's,
 * and are left out. Needs `npm run build` first. */

import { readFileSync } from "node:fs";

import { allTools } from "../../dist/tools/index.js";

const rows = process.argv
  .slice(2)
  .flatMap((f) => readFileSync(f, "utf8").trim().split("\n"))
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((r) => !(r.error ?? "").includes("-32602"));

let out = "| Tool | What it does | Live result |\n|---|---|---|\n";
for (const t of allTools) {
  const mine = rows.filter((r) => r.name === t.name);
  const ok = mine.filter((r) => r.ok).length;
  const known = mine.some((r) => !r.ok && r.expectFail);
  const status = !mine.length ? "— not tested" : ok === mine.length ? "✅ worked" : ok ? `⚠️ worked ${ok}/${mine.length}` : known ? "❌ failed (known bug)" : "❌ failed";
  out += `| \`${t.name}\` | ${t.title} | ${status} |\n`;
}
process.stdout.write(out);
