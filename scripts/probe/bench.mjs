#!/usr/bin/env node
/** Benchmark (docs/ACTION_PLAN.md step 0.4): one reference part built with the tools as they are, so every speed
 *  step can be measured against it. A bracket of 31 features: a 6 × 3 × 0.25 in base, a 6 × 3 in upright, two ribs,
 *  ten through holes, a union, a fillet and a chamfer; then the three reads a person would ask for (measure, mass
 *  properties, a picture). It uses only tools that worked in the 2026-12-02 review (no patterns, thicken or arcs).
 *
 *   npm run build && node scripts/probe/bench.mjs            # prints the numbers
 *   node scripts/probe/bench.mjs --record "label"           # also appends a row to docs/BENCHMARK.md
 *
 * "Tool calls" is the number of round trips Claude would make; the time is the tools' own (Onshape + server),
 * not Claude's thinking between calls, which in practice adds several seconds per call. */

import { appendFileSync, existsSync, writeFileSync } from "node:fs";

import { call, rate, totals } from "./lib.mjs";

const label = process.argv.includes("--record") ? process.argv[process.argv.indexOf("--record") + 1] ?? "run" : null;
const t0 = performance.now();
const doc0 = await call("setup", "onshape_create_document", { name: `onshape-mcp bench ${new Date().toISOString().slice(0, 16)}`, public: true });
if (!doc0) process.exit(1);
const doc = doc0.id;
const ws = doc0.defaultWorkspace?.id;
const ps = await call("setup", "onshape_create_part_studio", { doc, ws, name: "Bracket" });
const B = { doc, ws, elem: ps.id };
const setupCalls = totals.calls;
const setupBytes = totals.bytes;
const setupReq = totals.onshape;
const tBuild = performance.now();

const feature = async (sketchTool, sketchArgs, featureTool, featureArgs) => {
  const s = await call("build", sketchTool, { ...B, ...sketchArgs });
  return call("build", featureTool, { ...B, sketch: s?.featureId, ...featureArgs });
};
await feature("onshape_sketch_rectangle", { plane: "Top", corner1: [0, 0], corner2: [6, 3] }, "onshape_extrude", { depth: 0.25 });
await feature("onshape_sketch_rectangle", { plane: "Front", corner1: [0, 0], corner2: [6, 3] }, "onshape_extrude", { depth: 0.5, end_type: "SYMMETRIC" });
await feature("onshape_sketch_rectangle", { plane: "Top", corner1: [0.5, 0.25], corner2: [0.75, 1.5] }, "onshape_extrude", { depth: 1.5 });
await feature("onshape_sketch_rectangle", { plane: "Top", corner1: [5.25, 0.25], corner2: [5.5, 1.5] }, "onshape_extrude", { depth: 1.5 });
await call("build", "onshape_boolean_union", B);
for (const [x, y] of [[1.25, 1], [3, 1], [4.75, 1], [1.25, 2.25], [3, 2.25], [4.75, 2.25]])
  await feature("onshape_sketch_circle", { plane: "Top", center: [x, y], radius: 0.13 }, "onshape_hole", { end_type: "THROUGH_ALL" });
for (const [x, z] of [[1.5, 1.5], [4.5, 1.5], [1.5, 2.5], [4.5, 2.5]])
  await feature("onshape_sketch_circle", { plane: "Front", center: [x, z], radius: 0.13 }, "onshape_hole", { end_type: "THROUGH_ALL" });
await call("build", "onshape_chamfer", { ...B, circular: true, width: 0.02 });
await call("build", "onshape_fillet", { ...B, query: "query = qGeometry(qOwnedByBody(qAllModifiableSolidBodies(), EntityType.EDGE), GeometryType.LINE);", radius: 0.02 });
const buildMs = Math.round(performance.now() - tBuild);
const build = { calls: totals.calls - setupCalls, bytes: totals.bytes - setupBytes, onshape: totals.onshape - setupReq, failed: totals.failed };

await call("report", "onshape_measure", B);
await call("report", "onshape_mass_properties", B);
await call("report", "onshape_shaded_view", { ...B, out: "bench-bracket.png" });
const all = { calls: totals.calls - setupCalls, bytes: totals.bytes - setupBytes, onshape: totals.onshape - setupReq };
await call("cleanup", "onshape_delete_document", { doc });

const row = `| ${new Date().toISOString().slice(0, 10)} | ${label ?? "run"} | ${build.calls} | ${build.bytes} | ${build.onshape} | ${buildMs} | ${all.calls} | ${all.bytes} | ${all.onshape} | ${build.failed} |`;
console.log(`\nBuild: ${build.calls} tool calls, ${build.bytes} reply bytes, ${build.onshape} Onshape requests, ${buildMs} ms, ${build.failed} failed.`);
console.log(`With the report: ${all.calls} calls, ${all.bytes} bytes, ${all.onshape} requests. Total ${Math.round(performance.now() - t0)} ms. Rate limit left: ${rate.remaining ?? "?"}.`);
if (label) {
  const file = new URL("../../docs/BENCHMARK.md", import.meta.url);
  if (!existsSync(file))
    writeFileSync(file, "# Benchmark: the 31-feature bracket (scripts/probe/bench.mjs)\n\n| Date | Label | Build calls | Build reply bytes | Build Onshape requests | Build ms | With report: calls | bytes | requests | Failed |\n|---|---|---|---|---|---|---|---|---|---|\n");
  appendFileSync(file, row + "\n");
  console.log("Recorded in docs/BENCHMARK.md");
}
process.exit(build.failed ? 1 : 0);
