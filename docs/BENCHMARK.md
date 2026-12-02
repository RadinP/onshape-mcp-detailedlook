# Benchmark: the 31-feature bracket

Made by `scripts/probe/bench.mjs` (docs/ACTION_PLAN.md step 0.4). Each row is one run; `--record "label"`
appends it. "Build calls" is the number of tool calls (Claude round trips) to build the part; the times are the
tools' own and leave out Claude's thinking between calls, which in practice adds several seconds per call.

| Date | Label | Build calls | Build reply bytes | Build Onshape requests | Build ms | With report: calls | bytes | requests | Failed |
|---|---|---|---|---|---|---|---|---|---|
