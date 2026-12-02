# Onshape MCP (`RadinP/onshape-mcp-detailedlook`): review, live test and action plan

_Version 1.1, 2026-12-02 (v1 the review and plan; v1.1 Phase 0 done, Radin's answers, the rate limit). Written by Claude with Radin. Covers the fork at commit `63f39d1` (upstream
`gpambrozio/onshape-mcp` v0.3.0 plus unreleased fixes). Nothing in the fork has been changed yet: this
document is the plan, made before any change, as Radin asked. **Phase 0 is done; Phase 1 starts in a new chat (§10).**_

**How to use this file:** §1 is the short version. §2–§5 are what we found. §6 is the step-by-step plan,
in order, one commit per step. §7 has the rules we work by, §8 the open questions, and §9 the full tool
list with each tool's live result. Keep it in the fork as `docs/ACTION_PLAN.md` and update its "Status"
lines as steps finish.

---

## 1. The short version

- **What it is:** an MCP server that lets Claude drive Onshape: create documents, sketch, build features,
  assemble, draw and export. About 8,900 lines of TypeScript, **93 tools**, **99 unit tests** (all pass).
  MIT licence, so we are free to change, use and share it.
- **Is it good?** The bones are good. It signs in through the browser and keeps keys safe, it checks that
  each feature actually built (Onshape quietly accepts broken features otherwise), and it retries when
  Onshape is busy. It is also a young project with clear gaps.
- **Live test (§4):** we ran it against Radin's Onshape account. **77 of the 93 tools were exercised: 68
  worked, 3 worked only sometimes, 6 failed, 16 were not tested.** Seven real bugs were found (§5.3).
- **What holds it back:** it is slow to build with (one feature per Claude round trip), its replies are
  bulky (raw Onshape data, up to 225 KB), it loads ~22,000 tokens of tool definitions into every chat,
  it mixes units, its sketches are not parametric, it cannot reliably pick a face, and several common
  features are missing.
- **The plan (§6):** first fix what is broken, then make it fast (a "build a whole part in one call"
  tool, short replies, tool sets, a units setting), then add design power (proper face picking,
  parametric sketches, real holes, sheet metal, more features, hole patterns from point lists), then
  engineering helpers (a one-call design report, version diffs, a link to Statics Studio), then install
  it on Radin's PC.

---

## 2. What the fork is

| | |
|---|---|
| Repository | `RadinP/onshape-mcp-detailedlook` (fork of `gpambrozio/onshape-mcp`) |
| Language | TypeScript on Node.js ≥ 20; ES modules; `zod` schemas; MCP SDK 1.30 |
| Size | ~8,900 lines: `src/tools` (tool definitions), `src/builders` (feature JSON), `src/api` (REST calls), `src/auth` (sign-in) |
| Tests | 99 unit tests (`npm test`), plus a live smoke script (`scripts/smoke.mjs`: read-only, `--write`, `--assembly <doc>`) |
| Licence | MIT. Its REST wrappers and feature builders come from `am-will/onshape-cli` (MIT), credited in `NOTICE` |
| Install for users | `npx -y @gpambrozio/onshape-mcp`, or a `.mcpb` bundle for Claude Desktop |
| Sign-in | Browser sign-in that walks you to an API key; or a stored key pair; or OAuth; or `ONSHAPE_ACCESS_KEY` / `ONSHAPE_SECRET_KEY` |
| Units | Inputs in **inches and degrees**; Onshape stores metres |

How a tool works, in one line: a tool's handler builds Onshape's feature JSON (`src/builders`), posts it
(`src/api`), then reads the feature's state back to confirm it regenerated (`src/tools/feature-helpers.ts`),
and returns the raw Onshape reply in a `{ ok, result }` envelope (`src/tools/shapes.ts`).

---

## 3. What it already has (93 tools)

| Area | Tools |
|---|---|
| Sign-in (5) | Browser login, API key, status, logout |
| Documents (13) | List, search, create, rename, delete, versions, workspaces, find Part Studios |
| Part Studio (15) | List features, mass properties, measure (bounding box, volume), clearance between bodies, check for errors, add, edit or delete features, rollback, run FeatureScript |
| Sketches (6) | Rectangle, circle, line, circle with axis, a free mix of lines/circles/arcs/rectangles, plus one test shape (a candy-cane path) |
| Features (15) | Extrude, "hole", thicken, revolve, sweep, fillet, chamfer, shell, draft, boolean, union all, mirror, linear and circular patterns, offset plane |
| Geometry (3) | List edges, find round edges, edges made by a feature |
| Variables (4) | Read and set variables, configurations |
| Export (5) | STL, STEP and other formats, a rendered picture, thumbnails |
| Assemblies (17) | Insert, move, delete parts; mates and mate connectors; gear, rack and screw relations; drive mates; BOM; assembly mass |
| Drawings (3) | Create, list views, export |
| Other (7) | FeatureScript files, part properties (name, part number, material), and a raw "call any Onshape API" tool |

The full list, tool by tool with its live result, is §9.

---

## 4. Live test (2026-12-02)

### 4.1 How it was run
- **Where:** a Claude Code cloud session on the environment **"Onshape CAD"** (made for this; it allows only
  `cad.onshape.com` and holds Radin's API key as a network secret the proxy adds to each request; Claude
  never sees the key). The fork was built and its server driven over MCP exactly as Claude Desktop would
  drive it, with `NODE_USE_ENV_PROXY=1` and placeholder `ONSHAPE_ACCESS_KEY` / `ONSHAPE_SECRET_KEY`.
- **Account:** Radin's Onshape account (free / education plan: **every document is public**). Before the
  test Radin's 17 documents were moved to Trash at his request; the 105 shared by Ansh Aryan were left.
- **What ran:** the fork's own smoke script in all three modes, then four probe scripts calling every tool
  we could, in a test document **"Claude MCP test"** (public; id `1b57cba461997ca8e73db993`; Part Studios
  "Probe" and "Features", an assembly, a drawing, a version "V1 probe", Feature Studios). It is left in
  place for the next round of testing and is safe to delete.

### 4.2 Results
| | |
|---|---|
| Calls made (excluding our own typing mistakes) | 101 in the probes, plus ~45 in the smoke scripts |
| Tools exercised | **77 of 93**: 68 worked, 3 worked only sometimes, 6 failed, 16 not tested |
| Smoke scripts | read-only ✅, `--write` ✅ except STL export, `--assembly` ✅ (all of it) |
| Onshape's own speed | a feature write ~0.5 s (write + regeneration check), a read ~0.2 s, STEP export ~4 s, drawing PDF ~7 s |
| Reply size per feature written | median **4.7 KB** (≈1,200 tokens), up to 27 KB (the candy-cane sketch) |
| Biggest replies | feature list **147 KB** (25 features) and **225 KB** (41 features, spilled to a file), BOM 19.5 KB for 2 parts |
| Tool definitions | **~89,000 characters ≈ 22,000 tokens**, loaded into every chat |
| Onshape's rate limit | after ~1,300 requests in a day, feature tools answered 429 with `Retry-After` ≈ 84,000 s (≈ 23½ h). **Corrected 2026-12-02 16:45 UTC:** the allowance is **per endpoint**, not per account, and the one that ran out is **reading a Part Studio's feature list** (`GET …/features`, any API version). Adding features (`POST …/features`, 3,000 a day), listing documents (1,000), feature specs (100) and the rest kept their own allowances. The server reads the feature list before and after every write (the regeneration check), so that one endpoint stops every feature tool. Plan tests around it (§7); step 2.5 cuts these reads |

**What worked well:** documents, Part Studios, rectangle/circle/line sketches, extrude (blind, symmetric,
through-all, new/add/remove), the cut "hole", fillet, chamfer, revolve, sweep, shell, draft (with correct
queries), mirror, offset plane, boolean union, variables, measure, clearance, validation, mass properties
(raw), FeatureScript evaluation, rendered pictures (returned inline), STEP export, versions, search,
assemblies with Part Studio mate connectors, revolute/slider mates, gear/rack/screw/linear relations,
driving mate values, BOM, assembly mass, Feature Studios, drawings created, drawing PDF exported.

**What did not** is §5.3.

### 4.3 What the speed numbers mean
Onshape itself is quick. The time goes into **Claude**: each feature is a separate tool call, and each call
means Claude reading the reply and writing the next request (several seconds, plus ~1,200 tokens of reply).
A 30-feature part is 30 such round trips. That is why the batch "build" tool (step 2.2) is the biggest win.

---

## 5. What holds it back

### 5.1 Speed and efficiency
1. **One feature per step.** Every feature is a separate Claude round trip plus two Onshape calls (write,
   then check). A 30-feature part means 30 back-and-forths. There's no way to send several features at
   once. This is the biggest speed cost.
2. **Bulky replies.** Results come back as raw, pretty-printed Onshape data, up to 200 KB per reply before
   it spills to a file. Claude has to read all of it, which is slow and wastes context. _Live:_ 4.7 KB per
   feature; the feature list 147–225 KB; a spilled reply forces an extra file read.
3. **Heavy tool definitions.** The 93 tools' descriptions come to about 22,000 tokens loaded into every
   chat, even if you only use five of them.
4. **Inches only, and mixed.** Everything is typed in inches, except mass properties, which come back as
   Onshape's raw metric numbers (kg, m). That's easy to misread. _Live:_ mass properties came back as
   `[value, min, max]` triples in m³ and m, with mass 0 and `hasMass: false` because no material was set,
   and nothing said so in plain words.

### 5.2 Design capability
5. **Sketches aren't parametric.** Shapes are fixed coordinates with no dimensions or constraints, so
   changing a design means rebuilding it rather than editing a dimension. _Live:_ Onshape reports every
   sketch as `UNDERDEFINED`.
6. **It can't reliably pick a face to sketch on.** "Sketch on a face made by feature X" means all the faces
   that feature made (top, bottom and sides of an extrude), so there's no way to say "the top face". Only
   the three default planes and offset planes are dependable. _Live:_ asked to sketch on the plate's
   extrude, it landed on a **side face** (normal −Y through the origin), not the top (+Z at 0.5 in).
7. **The "hole" tool isn't Onshape's Hole feature.** It's just a round cut: no tapped, counterbored or
   standard-size holes.
8. **Common features are missing:**
   - Sheet metal (the snout's formed channel side frames are exactly this)
   - Loft, split, move/copy bodies, rib, helix
   - Extrude "up to a face" or "up to the next body", or in two directions
   - Slots, polygons, splines and points in sketches
   - Patterns from a list of positions (like roller holes)

### 5.3 Bugs found in the live test
| # | Tool | What happened | Cause (from the code) |
|---|---|---|---|
| B1 | `onshape_thicken` | Always HTTP 400 "Could not resolve type id 'BTMFeature-134'…" | `buildThicken` returns a bare `BTMFeature-134`; every other builder wraps it with `featureCall()` in a `BTFeatureDefinitionCall-1406`. One-line fix |
| B2 | `onshape_linear_pattern`, `onshape_circular_pattern` with `type: FEATURE` | Regenerate with ERROR (holes and lugs not repeated) | The features go in the `entities` query; Onshape's feature pattern takes the list of features in `instanceFunction`. Part patterns not yet tested |
| B3 | `onshape_rollback` | "Use a large number to roll fully forward" gives HTTP 409; the tool also forbids −1. Features added while the bar is back are **inserted in the middle of the history**, and `onshape_get_features` only shows features above the bar, with no warning | Index must be exactly the feature count; nothing tells Claude where the bar is |
| B4 | `onshape_create_sketch` with arcs | A closed slot (two lines, two arcs) never forms a region, so it cannot be extruded | Unconstrained arcs whose ends only touch by coordinates, and/or the negative start angle (−90°). To confirm |
| B5 | `onshape_assembly_mate_connector` | `TOP` inference: HTTP 400 (bad parameter value); `CENTROID`: regenerates with ERROR | The implicit-connector payload; the Part Studio connectors used by the smoke test work |
| B6 | `onshape_get_thumbnail` | HTTP 404 on new elements | Onshape makes thumbnails later; the tool should say so, or fall back to `onshape_shaded_view` |
| B7 | `onshape_export_drawing` | The PDF is one near-empty page (1.5 KB) | `onshape_create_drawing` appears to make a sheet with no model views. To confirm |
| E1 | `onshape_export_stl` (environment, not code) | "fetch failed" in the cloud session | Onshape redirects downloads to its regional host `cad-usw2.onshape.com`, which the cloud environment doesn't allow or send the key to. Works on a PC. Fix: add that host's credential to "Onshape CAD" (step 0.3) |
| B8 | Every tool, once rate limited | Each call hangs until Claude's 60 s timeout, then the next one does too | On 429 the client retries reads up to 8 times, waiting up to 30 s each, even when Onshape says `Retry-After: 84393`; writes get no clear message. It should fail at once with "Onshape's API allowance is used up; try again in about N hours" |
| U1 | Patterns, draft, shell, mirror | Need hand-written FeatureScript queries (`qCapEntity`, `qNonCapEntity`…) | Usability: Claude has to guess query syntax; one wrong guess = an ERROR feature left in the model |
| U2 | Failed features stay in the model | An ERROR feature is created and left behind | "Applied" is honest, but there is no automatic undo |

---

## 6. The action plan, step by step

Each step is **one commit**, with its unit tests, a live check against the test document, a line in
`CHANGELOG.md` and its "Status" line here updated. Phases go in order; within a phase, steps go in order
unless marked otherwise.

### Phase 0: Set up (before any code change)
**0.1 Write access for Claude.** Radin approves Claude's push access to `RadinP/onshape-mcp-detailedlook`
(the request was refused once by the permission check; Radin can allow it when prompted, or add a rule).
Work on a branch `claude/improvements`, never on `main` directly. _Done when:_ Claude can push the branch.

**0.2 Commit this plan and the live probe.** Add this file as `docs/ACTION_PLAN.md` and the probe scripts
as `scripts/probe/` (they log every call's result, time and reply size to JSONL), with a short README.
_Done when:_ `node scripts/probe/run.mjs` reproduces §4's numbers on the test document.

**0.3 Finish the cloud environment.** Add `cad-usw2.onshape.com` to the "Onshape CAD" environment's
network secret (the same key), so STL and other redirected downloads work from the cloud. _Done when:_
`onshape_export_stl` passes in the smoke test from the cloud.

**0.4 Baseline numbers.** Record, for one reference part (a 30-feature bracket, script in
`scripts/probe/`), the number of tool calls, total reply bytes, Onshape calls and wall time. Every later
speed step is measured against this. _Done when:_ the baseline is in `docs/BENCHMARK.md`.

**0.5 Keep upstream in view.** Add `gpambrozio/onshape-mcp` as the `upstream` remote; before each phase,
check its new commits and merge them if useful. Rename the package (e.g. `@radinp/onshape-mcp`) only when
we first publish (step 5.2), so our installs never collide with the original.

### Phase 1: Fix what is broken (§5.3)
**1.1 Thicken (B1).** Wrap the payload with `featureCall`. Unit test on the payload shape; live: thicken a
rectangle region and a line.

**1.2 Feature patterns (B2).** Build `instanceFunction` with the feature ids for `type: FEATURE`; accept
feature ids directly (`features: [...]`) instead of a query. Live-test part, face and feature patterns,
linear and circular, and the circular axis given as a cylinder face, an edge or a default axis.

**1.3 Rollback made safe (B3).** Accept `index: "end"` (and −1) and translate it to the feature count;
`onshape_get_features` and every write reply state the rollback bar's position; writes while rolled back
warn ("inserted at position N of M, before features X…"). Live: roll back, add, roll to end, confirm order.

**1.4 Free-form sketches that close (B4).** Find the cause (angle normalisation and/or coincident
constraints); add coincident constraints where entities share end points so regions always form. Live:
a slot, a rounded rectangle, a D-shape all extrude.

**1.5 Instance mate connectors (B5).** Fix the inference payload against Onshape's
`BTMInferenceQueryWithOccurrence` format; live: TOP, CENTROID and MID_PLANE connectors and a mate between
two inserted blocks.

**1.6 Thumbnails and drawings (B6, B7).** Thumbnail: a clear "not generated yet, use shaded_view" message
(or auto-fallback). Drawing: confirm whether views are created; if not, add views (front, top, right,
isometric) on creation and an `onshape_add_drawing_view` tool. Live: the exported PDF shows the part.

**1.7 Rate limits, said plainly (B8).** On 429: if `Retry-After` is short (≤ 30 s) wait once and retry; if
longer, fail at once with the time to wait in hours/minutes and the remaining budget; every reply can carry
`rate_limit_remaining` when Onshape sends it. Unit-test with a mocked 429; live: nothing (don't burn the budget).

**1.8 Roll back a failed feature (U2).** New option `on_error: "keep" | "delete"` (default `delete` for the
new batch tool, `keep` for single tools so nothing changes silently), and a tool reply that says which.

### Phase 2: Faster CADing (efficiency)
**2.1 Short answers.** Every tool returns a compact summary by default: ids, OK/ERROR, the few numbers that
matter, the rollback position, warnings. A `detail: "full"` option (or the saved file) gives the raw data.
No pretty-printing. Specific shapes for: feature writes (`{feature_id, status, message?}`), feature list
(`[{id, name, type, status, suppressed}]` + rollback index), BOM (`[{item, part, qty, material, mass}]`),
metadata (only set properties), sketches (entity count + solve status). _Target:_ median reply per feature
written < 600 bytes (from 4.7 KB); feature list of 41 features < 6 KB (from 225 KB).

**2.2 The "build" tool.** `onshape_build`: one call takes an ordered recipe of steps (sketch, extrude,
hole, fillet, pattern, …, each named so later steps refer to earlier ones by name), posts them in order,
checks regeneration **once** at the end (plus on any step that fails), and returns one short summary: each
step's feature id and status, the part count, the bounding box, and (optional) a rendered picture.
On a failure it stops, reports the step and Onshape's message, and (by default) removes what it added.
_Target:_ the 30-feature reference part in **1–3 tool calls** (from 30+), total reply < 5 KB.

**2.3 Tool sets.** An environment variable / config option `ONSHAPE_MCP_TOOLSETS` (e.g.
`core,parts,export`) registers only those groups; `core` = sign-in, documents, the build tool, read and
report tools. Tighten every description to what Claude needs. _Target:_ tool definitions < 6,000 tokens for
the default set (from ~22,000).

**2.4 A units setting.** `ONSHAPE_MCP_UNITS=in|mm`, **default inches** (Radin 2026-12-02: ACP works in inches;
units don't change speed, so the fork's existing inches stay the default), applied to
every input and output, mass properties included (kg or lb, with `hasMass` turned into a plain "no
material set" warning). Each reply names its unit. _Done when:_ no tool returns a raw metre or m³ number.

**2.5 Fewer Onshape calls.** Reuse one regeneration read across a batch; cache the element list and the
feature list per microversion; skip the "before" read on updates unless asked. _Target:_ ≤ 1.2 Onshape
calls per feature in a batch (from 2–3).

**2.6 Measure again.** Re-run the 0.4 benchmark; record the numbers in `docs/BENCHMARK.md`.

### Phase 3: More design power
**3.1 Pick faces properly.** A face selector usable everywhere a face, plane or edge is taken: by
feature + cap (`top`/`bottom`/`start`/`end`), by direction ("normal +Z"), by point ("the face at x,y,z"),
by largest/smallest, by name; returns the face's id and frame. Sketch tools accept it. _Live:_ sketching
on "the top face of the plate" lands on the top.

**3.2 Selectors instead of FeatureScript (U1).** Patterns, mirror, draft, shell, fillet and chamfer accept
plain selectors (`{feature, cap}`, `{edges_of, type: circle}`, `{axis: "Z"}`) and build the query
themselves; raw queries still accepted.

**3.3 Richer sketches.** Points, polygons, slots, splines, ellipses, fillets in sketches; construction
geometry; text optional.

**3.4 Parametric sketches.** Constraints (coincident, horizontal, vertical, tangent, equal, parallel,
perpendicular, concentric) and dimensions (length, radius, diameter, distance, angle), each dimension
optionally tied to a Part Studio variable. _Done when:_ changing a variable resizes the part with no
rebuild (live test).

**3.5 Onshape's real Hole feature.** Simple, counterbore, countersink, tapped (with standard sizes from
Onshape's hole tables), blind or through, placed at sketch points or a list of positions.

**3.6 Extrude and revolve end conditions.** Up to face, up to next, up to vertex, two directions, draft on
extrude, offset start.

**3.7 Sheet metal.** Sheet-metal model from a sketch, flange, bend, hem, tab, form, flat pattern, and DXF
export of the flat. _Live:_ a 6.5 × 2 in formed channel, 11 ga, 72 in long (the snout's side rail).

**3.8 More solid features.** Loft, split, transform (move/copy/rotate bodies), rib, helix, pattern along a
curve, delete/replace face, offset surface.

**3.9 Hole patterns from a list of positions.** `positions: [[x, y], …]` for holes and sketch circles,
with optional per-point diameters; accepts a CSV/JSON file. This is the Statics Studio link (step 4.3).

### Phase 4: Engineering helpers
**4.1 A one-call design report.** For a Part Studio or assembly: each part's name, material, mass,
volume, centre of gravity, bounding box, surface area, and the totals; missing materials flagged; units
from 2.4. Optionally a rendered picture and a STEP export in the same call.

**4.2 What changed.** Compare two versions (or a version and the workspace): features added, removed,
edited, suppressed; and the report's numbers side by side (mass, CG, size), with the differences.

**4.3 Statics Studio ⇄ Onshape.**
- *Statics Studio → Onshape:* read a conveyor design file (`.json`, the sandbox's Save format) and build
  the snout's side rail: the formed channel (3.7), the roller holes from the roller profile (3.9: each
  roller's position along the frame and its height), the actuator lug and the spring pins.
- *Onshape → Statics Studio:* the report (4.1) for the snout as a conveyor design patch: `boomWeight`,
  `boomCg`, frame depth, roller positions; so the sandbox's yellow estimates become measured numbers.

**4.4 Design-check helpers.** Minimum wall thickness, interference between parts in an assembly, hole
edge distances, simple stress hint for a bracket (optional, later).

### Phase 5: Use it for real
**5.1 Docs.** README for our fork: what changed, the tool sets, the units, the build tool's recipe format
with examples (a bracket, a plate with a hole pattern, a formed channel).

**5.2 Install on Radin's PC.** Package as a `.mcpb` for Claude Desktop and/or `npx` (renamed package),
connect it, and run the smoke test there. Step-by-step instructions in the README.

**5.3 Real project test.** Model the snout's side rail and a lug with it from Statics Studio's numbers;
compare against the SolidWorks/CAD values.

### Phase 6 (optional): Give back
Offer the bug fixes (Phase 1) to `gpambrozio/onshape-mcp` as pull requests; larger features only if the
author wants them.

### Status
| Step | Status |
|---|---|
| Review and live test (§2–§5) | ✅ done 2026-12-02 |
| 0.1 Write access, branch `claude/improvements` | ✅ done 2026-12-02 |
| 0.2 This plan and `scripts/probe/` committed | ✅ done 2026-12-02 (`run.mjs`, `bench.mjs`, `tooltable.mjs`, `lib.mjs`, README) |
| 0.3 Regional host `cad-usw2.onshape.com` | ✅ done 2026-12-02: STL export passes in the smoke test from the cloud |
| 0.4 Baseline benchmark | ⏳ script ready (`scripts/probe/bench.mjs`). **Blocked 2026-12-02 16:45 UTC:** the feature-list read (`GET …/features`) is still out of allowance until about **16:00 UTC 2026-12-03**; writes work. `lib.mjs` now names the request that got a 429 |
| 0.5 Upstream remote | ✅ `upstream` = `gpambrozio/onshape-mcp`; it has no commits past the fork (`63f39d1`) |
| Phase 1 | ⏳ next, in a new chat (§10). Steps 1.1–1.8 |
| Phase 2–6 | not started |

---

## 7. How we work (the rules)

- **One commit per step**, on the branch; push after each so the other Claude account sees it. Never
  force-push.
- **Every change is tested twice:** unit tests (`npm test`, payload shapes) and live on the test document
  (`scripts/probe/` and `scripts/smoke.mjs`). A step isn't done until both pass.
- **Nothing is silently changed in a model:** a failed feature is reported (and removed only where the
  tool says so); destructive tools keep `destructiveHint`.
- **Plain-words replies:** every tool reply says what happened in a sentence a person can read.
- **The plan stays current:** each step updates §6's Status table and `CHANGELOG.md`; new requests go
  into the existing phases, not new side phases.
- **Keys and privacy:** keys never appear in chat, code, logs or commits; the free account makes every
  document public, so nothing private or company-owned goes in it.
- **Mind the rate limit:** a full `run.mjs` costs ~220 Onshape requests, `bench.mjs` ~75, the smoke test
  `--write` ~45. Onshape counts **each endpoint separately**; the scarce one is the feature-list read
  (`GET …/features`), which every feature tool calls twice. Unit tests first, one live check per step (the part of `run.mjs` the step touches, or a
  small script), the full probe at the end of a phase. If Onshape answers 429 with a long `Retry-After`,
  stop live testing for the day and say so.

---

## 8. Questions for Radin

Answered 2026-12-02: push access granted (0.1); **inches by default** (2.4); the regional host added (0.3);
Phase 1 comes next, in a new chat.

Still open:
1. **Package name** when we publish (step 5.2), e.g. `@radinp/onshape-mcp`.
2. **API limits:** Onshape counts API calls per plan; on 2026-12-02 the account was blocked from modelling
   writes for ~23½ hours after ~1,300 requests. Check Account → Developer for the allowance. If it's too tight
   for development, a second free account just for testing (its own API key, saved the same way) doubles it.

---

## 9. Appendix: every tool and its live result (2026-12-02)

✅ worked · ⚠️ worked only some of the time (see §5.3) · ❌ failed · — not tested yet.
"Smoke test" = passed in the fork's own `scripts/smoke.mjs` today.

| Area | Tool | What it does | Live test 2026-12-02 |
|---|---|---|---|
| Sign-in | `onshape_login` | Sign in to Onshape | — not tested |
| Sign-in | `onshape_login_status` | Check the pending Onshape login | — not tested |
| Sign-in | `onshape_set_api_key` | Store an Onshape API key pair | — not tested |
| Sign-in | `onshape_auth_status` | Show Onshape sign-in status | ✅ worked (smoke test) |
| Sign-in | `onshape_logout` | Forget stored Onshape credentials | — not tested |
| Documents | `onshape_list_documents` | List Onshape documents | ✅ worked (smoke test) |
| Documents | `onshape_search_documents` | Search Onshape documents | ✅ worked |
| Documents | `onshape_get_document` | Get an Onshape document | — not tested |
| Documents | `onshape_get_document_summary` | Summarize an Onshape document | ✅ worked |
| Documents | `onshape_create_document` | Create an Onshape document | ✅ worked (smoke test) |
| Documents | `onshape_update_document` | Rename an Onshape document | — not tested |
| Documents | `onshape_delete_document` | Delete an Onshape document | ✅ worked (smoke test) |
| Documents | `onshape_get_workspaces` | List workspaces | ✅ worked (smoke test) |
| Documents | `onshape_get_elements` | List elements in a workspace | ✅ worked |
| Documents | `onshape_find_part_studios` | Find Part Studios by name | — not tested |
| Documents | `onshape_list_versions` | List document versions | ✅ worked |
| Documents | `onshape_create_version` | Create a document version | ✅ worked |
| Documents | `onshape_delete_element` | Delete an element | — not tested |
| Part Studio | `onshape_create_part_studio` | Create a Part Studio | ✅ worked |
| Part Studio | `onshape_get_features` | List Part Studio features | ✅ worked |
| Part Studio | `onshape_get_feature_specs` | Get feature specifications | — not tested |
| Part Studio | `onshape_get_sketch_info` | Get sketch geometry | ✅ worked |
| Part Studio | `onshape_get_body_details` | Get body topology | ✅ worked |
| Part Studio | `onshape_get_parts` | List parts | ✅ worked |
| Part Studio | `onshape_mass_properties` | Get mass properties | ✅ worked |
| Part Studio | `onshape_measure` | Measure the model | ✅ worked |
| Part Studio | `onshape_clearance` | Measure clearance between two bodies | ✅ worked (smoke test) |
| Part Studio | `onshape_validate_part_studio` | Validate a Part Studio | ✅ worked |
| Part Studio | `onshape_add_feature` | Add a raw feature | ✅ worked (smoke test) |
| Part Studio | `onshape_update_feature` | Update a feature | — not tested |
| Part Studio | `onshape_delete_feature` | Delete a feature | ✅ worked |
| Part Studio | `onshape_rollback` | Move the rollback bar | ⚠️ worked 3/4 |
| Part Studio | `onshape_eval_featurescript` | Evaluate FeatureScript | ✅ worked |
| Sketches | `onshape_sketch_rectangle` | Sketch a rectangle | ✅ worked |
| Sketches | `onshape_sketch_circle` | Sketch a circle | ✅ worked |
| Sketches | `onshape_sketch_line` | Sketch a line | ✅ worked |
| Sketches | `onshape_sketch_circle_axis` | Sketch a circle with a revolve axis | ✅ worked |
| Sketches | `onshape_create_sketch` | Sketch arbitrary entities | ✅ worked |
| Sketches | `onshape_sketch_candy_cane_path` | Sketch a hooked sweep path | ✅ worked |
| Features | `onshape_extrude` | Extrude a sketch | ⚠️ worked 6/8; ✅ in the smoke test |
| Features | `onshape_hole` | Cut a hole | ✅ worked |
| Features | `onshape_thicken` | Thicken a sketch | ❌ failed |
| Features | `onshape_revolve` | Revolve a sketch | ✅ worked |
| Features | `onshape_sweep` | Sweep a profile along a path | ✅ worked |
| Features | `onshape_fillet` | Fillet edges | ✅ worked |
| Features | `onshape_chamfer` | Chamfer edges | ✅ worked |
| Features | `onshape_shell` | Shell a body | ✅ worked |
| Features | `onshape_draft` | Draft faces | ⚠️ worked 1/2 |
| Features | `onshape_boolean` | Boolean bodies | — not tested |
| Features | `onshape_boolean_union` | Union every body | ✅ worked |
| Features | `onshape_mirror` | Mirror geometry | ✅ worked |
| Features | `onshape_linear_pattern` | Linear pattern | ❌ failed |
| Features | `onshape_circular_pattern` | Circular pattern | ❌ failed |
| Features | `onshape_offset_plane` | Create an offset plane | ✅ worked |
| Geometry | `onshape_get_edges` | List edges | ✅ worked |
| Geometry | `onshape_find_circular_edges` | Find circular edges | ✅ worked (smoke test) |
| Geometry | `onshape_find_edges_by_feature` | Find edges created by a feature | ✅ worked |
| Variables | `onshape_get_variables` | List Part Studio variables | ✅ worked (smoke test) |
| Variables | `onshape_set_variable` | Set a Part Studio variable | ✅ worked (smoke test) |
| Variables | `onshape_get_configuration` | Get element configuration | ✅ worked |
| Variables | `onshape_encode_configuration` | Encode a configuration | — not tested |
| Export | `onshape_export_stl` | Export STL | ❌ failed |
| Export | `onshape_export` | Export CAD format | ✅ worked |
| Export | `onshape_shaded_view` | Render the model | ✅ worked |
| Export | `onshape_get_thumbnail` | Download the element thumbnail | ❌ failed |
| Export | `onshape_thumbnail_info` | List thumbnail sizes | — not tested |
| Assemblies | `onshape_create_assembly` | Create an assembly | ✅ worked |
| Assemblies | `onshape_get_assembly` | Get assembly structure | ✅ worked |
| Assemblies | `onshape_insert_instance` | Insert an instance | ✅ worked |
| Assemblies | `onshape_delete_instance` | Delete an instance | — not tested |
| Assemblies | `onshape_transform_instance` | Transform instances | ✅ worked |
| Assemblies | `onshape_get_assembly_features` | List assembly features | ✅ worked |
| Assemblies | `onshape_assembly_mate_connector` | Add a mate connector | ❌ failed |
| Assemblies | `onshape_assembly_mate` | Add a mate | ✅ worked (smoke test) |
| Assemblies | `onshape_assembly_group` | Group instances | — not tested |
| Assemblies | `onshape_assembly_add_feature` | Add a raw assembly feature | ✅ worked (smoke test) |
| Assemblies | `onshape_update_assembly_feature` | Update an assembly feature | ✅ worked (smoke test) |
| Assemblies | `onshape_delete_assembly_feature` | Delete an assembly feature | ✅ worked (smoke test) |
| Assemblies | `onshape_assembly_relation` | Relate two mates | ✅ worked (smoke test) |
| Assemblies | `onshape_get_mate_values` | Get mate values | ✅ worked |
| Assemblies | `onshape_set_mate_values` | Set mate values | ✅ worked (smoke test) |
| Assemblies | `onshape_get_bom` | Get the bill of materials | ✅ worked |
| Assemblies | `onshape_assembly_mass_properties` | Get assembly mass properties | ✅ worked |
| Drawings | `onshape_create_drawing` | Create a drawing | ✅ worked |
| Drawings | `onshape_get_drawing_views` | List drawing views | ✅ worked |
| Drawings | `onshape_export_drawing` | Export a drawing | ✅ worked |
| Feature Studio | `onshape_create_feature_studio` | Create a Feature Studio | ✅ worked |
| Feature Studio | `onshape_get_feature_studio` | Read a Feature Studio | ✅ worked |
| Feature Studio | `onshape_set_feature_studio` | Write a Feature Studio | ✅ worked (smoke test) |
| Feature Studio | `onshape_get_feature_studio_specs` | Get Feature Studio specs | ✅ worked |
| Properties | `onshape_get_metadata` | Get element or part metadata | ✅ worked |
| Properties | `onshape_set_metadata` | Set element or part metadata | — not tested |
| Raw API | `onshape_request` | Call any Onshape REST endpoint | ✅ worked |

_Untested so far (16): the four sign-in tools (login, login status, set API key, logout: sign-in was by environment key), get/rename document, find Part Studios, delete element, feature specs, update a Part Studio feature, boolean (other than union all), encode configuration, thumbnail sizes, delete instance, group instances, and writing part properties. They get live tests in step 0.2._


---

## 10. Handoff: starting Phase 1 in a new chat

**Where things are (2026-12-02):**
- Branch `claude/improvements` on `RadinP/onshape-mcp-detailedlook`, pushed, with a draft PR to `main`.
  Code unchanged from upstream `63f39d1`; this plan, `scripts/probe/` and nothing else are new.
- Cloud environment **"Onshape CAD"**: allows `cad.onshape.com` and `cad-usw2.onshape.com` and holds Radin's API
  key for both as network secrets. **Start the new chat on that environment**, or Onshape is unreachable.
- The account: Radin's own documents were moved to Trash on 2026-12-02 at his request; the 105 shared by Ansh
  Aryan remain; a public test document "Claude MCP test" (`1b57cba461997ca8e73db993`) remains from the review
  and can be deleted. Free plan: every new document is public.
- **Onshape's rate limit was hit at about 16:20 UTC on 2026-12-02** (modelling writes blocked for ~23½ h).
  Check it before live work: `curl -s -o /dev/null -D - https://cad.onshape.com/api/v6/documents?limit=1`
  shows `X-Rate-Limit-Remaining` **for that endpoint only**; the one that matters is a feature-list read,
  `curl -s -o /dev/null -D - https://cad.onshape.com/api/v9/partstudios/d/<doc>/w/<ws>/e/<elem>/features`; a tiny write (`node scripts/smoke.mjs --write`) shows whether writes work.

**Run commands in the cloud environment** (the key is added by the proxy, so placeholders are enough):
```bash
npm ci && npm run build && npm test
```
```bash
NODE_USE_ENV_PROXY=1 ONSHAPE_ACCESS_KEY=proxy-injected ONSHAPE_SECRET_KEY=proxy-injected ONSHAPE_MCP_AUTO_LOGIN=0 node scripts/smoke.mjs --write
```

**Exact next steps, in order:**
1. Step 0.4: run `node scripts/probe/bench.mjs --record "baseline (upstream 63f39d1)"` once writes work again;
   commit `docs/BENCHMARK.md`.
2. Phase 1, steps 1.1 → 1.8 (§6), one commit each with unit tests and one live check, then the full
   `scripts/probe/run.mjs` at the end of the phase; update §6's Status and `CHANGELOG.md` each time.

**Prompt to paste into the new chat:**
> Continue my Onshape MCP project: `RadinP/onshape-mcp-detailedlook`, branch `claude/improvements`. Use the
> "Onshape CAD" cloud environment. Read `docs/ACTION_PLAN.md` first (§10 is the handoff, §6 the steps, §7 the
> rules). Check Onshape's rate limit, run the baseline benchmark (step 0.4), then do Phase 1 step by step: one
> commit per step, unit tests plus one live check each, push after each commit, update the plan's Status table.
> Explain things to me in plain words, with numbered options when I have a choice to make.
