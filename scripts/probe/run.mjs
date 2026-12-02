#!/usr/bin/env node
/** Live probe: every tool we can call safely, against a real Onshape account (docs/ACTION_PLAN.md §4, step 0.2).
 *
 *   npm run build && node scripts/probe/run.mjs            # builds a throwaway public document, deletes it after
 *   node scripts/probe/run.mjs --keep                       # leaves the document for a look in Onshape
 *   PROBE_LOG=probe.jsonl node scripts/probe/run.mjs        # also logs every call as JSONL (for tooltable.mjs)
 *
 * Known bugs from the 2026-12-02 review are called with `expectFail` and print "(known bug)" when they fail and
 * "(bug fixed?)" when they pass, so the probe shows Phase 1's progress without failing on what is already known.
 * The sign-in tools that change stored credentials (login, set_api_key, logout) are not called. Exports go to
 * ONSHAPE_MCP_OUTPUT_DIR (default: the current directory). Exits 1 if anything unexpected failed. */

import { call, rate, summary, totals } from "./lib.mjs";

const KEEP = process.argv.includes("--keep");
const bug = { expectFail: true };
let unexpected = 0;
const step = async (...args) => {
  const r = await call(...args);
  if (r === null && !args[4]?.expectFail) unexpected += 1;
  return r;
};

if (rate.remaining !== null && rate.remaining < 300) console.log(`Only ${rate.remaining} Onshape requests left in this window; the probe needs about 220.`);

// ---- Documents ----
await step("auth", "onshape_auth_status");
await call("auth", "onshape_login_status", {}, "no login in progress: an error reply is the right answer");
const docName = `onshape-mcp probe ${new Date().toISOString().slice(0, 16)}`;
const created = await call("documents", "onshape_create_document", { name: docName }, "private (free accounts refuse)");
const doc0 = created ?? (await step("documents", "onshape_create_document", { name: docName, public: true }, "public"));
const doc = doc0.id;
const ws = doc0.defaultWorkspace?.id;
await step("documents", "onshape_get_document", { doc });
await step("documents", "onshape_update_document", { doc, description: "Throwaway: scripts/probe/run.mjs" });
await step("documents", "onshape_get_document_summary", { doc });
await step("documents", "onshape_get_workspaces", { doc });
await step("documents", "onshape_search_documents", { query: "onshape-mcp probe", limit: 3 });

// ---- Part Studio: a block, then every feature ----
const probe = await step("partstudio", "onshape_create_part_studio", { doc, ws, name: "Probe" });
const P = { doc, ws, elem: probe.id };
const blockSketch = await step("sketch", "onshape_sketch_rectangle", { ...P, plane: "Top", corner1: [0, 0], corner2: [4, 2] });
const block = await step("features", "onshape_extrude", { ...P, sketch: blockSketch?.featureId, depth: 1 });
await step("documents", "onshape_find_part_studios", { doc, ws, name: "Probe" });

const fs = await step("partstudio", "onshape_create_part_studio", { doc, ws, name: "Features" });
const F = { doc, ws, elem: fs.id };
const plateSketch = await step("sketch", "onshape_sketch_rectangle", { ...F, plane: "Top", corner1: [0, 0], corner2: [6, 2] });
const plate = await step("features", "onshape_extrude", { ...F, sketch: plateSketch?.featureId, depth: 0.25 });
// B6/U: "on a face of this feature" picks one of all its faces (a side face in the review), not the top.
const onFace = await step("sketch", "onshape_sketch_circle", { ...F, plane_feature: plate?.featureId, center: [1, 1], radius: 0.2 }, "plane_feature: which face?");
const onFaceInfo = await step("partstudio", "onshape_get_sketch_info", { ...F, sketch: onFace?.featureId });
const m = onFaceInfo?.sketches?.[0]?.sketchMatrix;
if (m) console.log(`   sketch normal (third column): [${m[2]}, ${m[6]}, ${m[10]}]; the plate's top face is [0, 0, 1]`);
await step("features", "onshape_hole", { ...F, sketch: onFace?.featureId, end_type: "THROUGH_ALL", opposite: true });
const holeSketch = await step("sketch", "onshape_sketch_circle", { ...F, plane: "Top", center: [0.5, 1], radius: 0.15 });
const hole = await step("features", "onshape_hole", { ...F, sketch: holeSketch?.featureId, end_type: "THROUGH_ALL" });
const xEdge = `query = qNthElement(qGeometry(qCreatedBy(makeId("${plate?.featureId}"), EntityType.EDGE), GeometryType.LINE), 0);`;
await call("features", "onshape_linear_pattern", { ...F, type: "FEATURE", entities: `query = qCreatedBy(makeId("${hole?.featureId}"));`, direction: xEdge, distance: 1, count: 5 }, "B2 feature pattern", bug);
await step("features", "onshape_linear_pattern", { ...F, type: "PART", entities: `query = qCreatedBy(makeId("${plate?.featureId}"), EntityType.BODY);`, direction: xEdge, distance: 3, count: 2 }, "part pattern");
await step("features", "onshape_fillet", { ...F, feature: plate?.featureId, radius: 0.03 });
await step("features", "onshape_chamfer", { ...F, circular: true, width: 0.01 });
const slot = await step("sketch", "onshape_create_sketch", { ...F, plane: "Front", name: "Slot", entities: [
  { type: "line", start: [8, 0], end: [10, 0] }, { type: "arc", center: [10, 0.5], radius: 0.5, startAngle: -90, endAngle: 90 },
  { type: "line", start: [10, 1], end: [8, 1] }, { type: "arc", center: [8, 0.5], radius: 0.5, startAngle: 90, endAngle: 270 } ] });
await call("features", "onshape_extrude", { ...F, sketch: slot?.featureId, depth: 0.25 }, "B4 slot of lines and arcs", bug);
const sym = await step("sketch", "onshape_sketch_rectangle", { ...F, plane: "Front", corner1: [8, 3], corner2: [10, 4] });
await step("features", "onshape_extrude", { ...F, sketch: sym?.featureId, depth: 0.25, end_type: "SYMMETRIC" }, "symmetric");
const axis = await step("sketch", "onshape_sketch_circle_axis", { ...F, plane: "Front", center: [0, 3], radius: 0.25, axis_start: [-1, 2], axis_end: [1, 2] });
await step("features", "onshape_revolve", { ...F, sketch: axis?.featureId });
const path = await step("sketch", "onshape_sketch_candy_cane_path", { ...F, plane: "Front", x: 12, bottom: 0, straight_height: 2, hook_radius: 0.5 });
const profile = await step("sketch", "onshape_sketch_circle", { ...F, plane: "Top", center: [12, 0], radius: 0.1 });
await step("features", "onshape_sweep", { ...F, profile: profile?.featureId, path: path?.featureId });
const thick = await step("sketch", "onshape_sketch_rectangle", { ...F, plane: "Top", corner1: [14, 0], corner2: [15, 1] });
await call("features", "onshape_thicken", { ...F, sketch: thick?.featureId, thickness: 0.1 }, "B1 thicken", bug);
const boxSketch = await step("sketch", "onshape_sketch_rectangle", { ...F, plane: "Top", corner1: [0, 4], corner2: [2, 6] });
const box = await step("features", "onshape_extrude", { ...F, sketch: boxSketch?.featureId, depth: 1 });
await step("features", "onshape_shell", { ...F, thickness: 0.1, query: `query = qCapEntity(id + "${box?.featureId}", CapType.END, EntityType.FACE);` }, "open top");
await step("features", "onshape_draft", { ...F, neutral: `query = qCapEntity(id + "${plate?.featureId}", CapType.START, EntityType.FACE);`, faces: `query = qNonCapEntity(id + "${plate?.featureId}", EntityType.FACE);`, angle: 2 });
await step("features", "onshape_mirror", { ...F, entities: `query = qCreatedBy(makeId("${box?.featureId}"), EntityType.BODY);`, plane_ids: ["JEC"] });
const cyl = await step("sketch", "onshape_sketch_circle", { ...F, plane: "Top", center: [10, 10], radius: 0.5 });
const cylinder = await step("features", "onshape_extrude", { ...F, sketch: cyl?.featureId, depth: 1 });
const lugSketch = await step("sketch", "onshape_sketch_rectangle", { ...F, plane: "Top", corner1: [10.4, 9.9], corner2: [11, 10.1] });
const lug = await step("features", "onshape_extrude", { ...F, sketch: lugSketch?.featureId, depth: 0.3 });
await call("features", "onshape_circular_pattern", { ...F, type: "FEATURE", entities: `query = qCreatedBy(makeId("${lug?.featureId}"));`, axis: `query = qGeometry(qCreatedBy(makeId("${cylinder?.featureId}"), EntityType.FACE), GeometryType.CYLINDER);`, count: 6 }, "B2 feature pattern", bug);
const cutter = await step("sketch", "onshape_sketch_rectangle", { ...F, plane: "Top", corner1: [9, 9.5], corner2: [9.6, 10.5] });
const cutBody = await step("features", "onshape_extrude", { ...F, sketch: cutter?.featureId, depth: 2 });
await step("features", "onshape_boolean", { ...F, op: "SUBTRACTION", tools: `query = qCreatedBy(makeId("${cutBody?.featureId}"), EntityType.BODY);`, targets: `query = qCreatedBy(makeId("${cylinder?.featureId}"), EntityType.BODY);` }, "subtraction");
const plane = await step("features", "onshape_offset_plane", { ...F, base_plane: "Top", offset: 2 });
await step("sketch", "onshape_sketch_circle", { ...F, plane_feature: plane?.featureId, center: [1, 1], radius: 0.2 }, "on the offset plane");
await step("features", "onshape_boolean_union", { ...F });

// ---- Reading ----
for (const name of ["onshape_get_features", "onshape_get_feature_specs", "onshape_get_parts", "onshape_get_body_details", "onshape_validate_part_studio", "onshape_mass_properties", "onshape_measure", "onshape_get_configuration", "onshape_get_variables", "onshape_get_edges"])
  await step("read", name, F);
await step("read", "onshape_find_circular_edges", F);
await step("read", "onshape_find_edges_by_feature", { ...F, feature: plate?.featureId });
await step("read", "onshape_eval_featurescript", { ...F, script: "function(context is Context, queries){ return size(evaluateQuery(context, qAllModifiableSolidBodies())); }" });
await step("read", "onshape_encode_configuration", { ...F, params: [] }, "no parameters");

// ---- Editing: variables, update, rollback, delete ----
await step("edit", "onshape_set_variable", { ...P, name: "depth", expression: "1.5 in" });
const pf = await step("read", "onshape_get_features", P);
const ext = pf?.features?.find((f) => f.featureId === block?.featureId);
if (ext) {
  const edited = JSON.parse(JSON.stringify(ext));
  for (const p of edited.parameters ?? []) if (p.parameterId === "depth") p.expression = "#depth";
  await step("edit", "onshape_update_feature", { ...P, feature_id: ext.featureId, feature: { feature: edited } }, "depth = #depth");
}
await step("edit", "onshape_rollback", { ...F, index: 2 });
await call("edit", "onshape_rollback", { ...F, index: 999 }, "B3 'a large number' rolls forward", bug);
const all = await step("read", "onshape_eval_featurescript", { ...F, script: "function(context is Context, queries){ return 0; }" });
void all;
// Roll forward by the real feature count (read straight from the API, since get_features shows only what's above the bar).
const raw = await step("other", "onshape_request", { method: "GET", path: `/api/v6/partstudios/d/${doc}/w/${ws}/e/${fs.id}/features` });
const count = raw?.features?.length ?? raw?.result?.features?.length;
if (count) await step("edit", "onshape_rollback", { ...F, index: count }, `index = feature count (${count})`);
await step("edit", "onshape_delete_feature", { ...F, feature_id: plane?.featureId });

// ---- Pictures, exports, properties ----
await step("export", "onshape_shaded_view", { ...F, out: "probe-features.png" });
await step("export", "onshape_thumbnail_info", F);
await call("export", "onshape_get_thumbnail", { ...F, out: "probe-thumb.png" }, "B6 new elements have none", bug);
await step("export", "onshape_export", { ...F, format: "STEP", out: "probe-features.step" });
await step("export", "onshape_export_stl", { ...P, out: "probe-block.stl" });
const meta = await step("meta", "onshape_get_metadata", P);
const desc = (meta?.properties ?? meta?.items?.[0]?.properties ?? []).find((p) => p.name === "Description" && p.editable !== false);
if (desc) await step("meta", "onshape_set_metadata", { ...P, properties: [{ propertyId: desc.propertyId, value: "set by the probe" }] });
else console.log("   (no editable Description property found in the metadata reply; set_metadata skipped)");

// ---- Versions and a drawing ----
const version = await step("documents", "onshape_create_version", { doc, ws, name: "V1 probe" });
await step("documents", "onshape_list_versions", { doc });
if (version?.id) {
  const drawing = await step("drawing", "onshape_create_drawing", { doc, ws, name: "Probe drawing", src_elem: probe.id, src_version: version.id });
  const views = await step("drawing", "onshape_get_drawing_views", { doc, ws, elem: drawing?.id });
  console.log(`   drawing views reported: ${JSON.stringify(views)?.slice(0, 160)}`);
  await step("drawing", "onshape_export_drawing", { doc, ws, elem: drawing?.id, out: "probe-drawing.pdf" }, "B7: check the PDF has the part");
}

// ---- Assembly ----
const asm = await step("assembly", "onshape_create_assembly", { doc, ws, name: "Probe assembly" });
const A = { doc, ws, elem: asm?.id };
await step("assembly", "onshape_insert_instance", { ...A, src_elem: probe.id, whole_studio: true, fixed: true });
await step("assembly", "onshape_insert_instance", { ...A, src_elem: probe.id, whole_studio: true });
await step("assembly", "onshape_insert_instance", { ...A, src_elem: probe.id, whole_studio: true });
const info = await step("assembly", "onshape_get_assembly", A);
const occ = (info?.rootAssembly?.instances ?? []).map((i) => i.id);
if (occ.length >= 3) {
  await step("assembly", "onshape_transform_instance", { ...A, paths: [[occ[1]]], transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0.0508, 0, 0, 0, 1] });
  await call("assembly", "onshape_assembly_mate_connector", { ...A, occurrence: occ[0], inference: "CENTROID" }, "B5", bug);
  await call("assembly", "onshape_assembly_mate_connector", { ...A, occurrence: occ[1], inference: "TOP" }, "B5", bug);
  await step("assembly", "onshape_assembly_group", { ...A, occurrences: [occ[1], occ[2]], name: "Probe group" });
  await step("assembly", "onshape_delete_instance", { ...A, node: occ[2] });
} else console.log(`   assembly instances not found (got ${occ.length})`);
await step("assembly", "onshape_get_assembly_features", A);
await step("assembly", "onshape_get_mate_values", A);
await step("assembly", "onshape_get_bom", A);
await step("assembly", "onshape_assembly_mass_properties", A);
await step("export", "onshape_shaded_view", { ...A, kind: "assemblies", out: "probe-assembly.png" });

// ---- Feature Studio, elements ----
const studio = await step("featurestudio", "onshape_create_feature_studio", { doc, ws, name: "Probe FS" });
await step("featurestudio", "onshape_get_feature_studio", { doc, ws, elem: studio?.id });
await step("featurestudio", "onshape_get_feature_studio_specs", { doc, ws, elem: studio?.id });
await step("documents", "onshape_get_elements", { doc, ws });
await step("documents", "onshape_delete_element", { doc, ws, elem: studio?.id });

// ---- Clean up ----
if (!KEEP) await step("documents", "onshape_delete_document", { doc });
else console.log(`\nKept: https://cad.onshape.com/documents/${doc}/w/${ws}`);
console.log(`\n${summary()}; ${unexpected} unexpected failure(s).`);
process.exit(unexpected ? 1 : 0);
void totals;
void rate;
