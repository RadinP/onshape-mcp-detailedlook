# Live probe and benchmark

Scripts that drive the built server over MCP (the way Claude does) against a real Onshape account. They are
how every step of `docs/ACTION_PLAN.md` is checked live. Build first: `npm run build`.

| Script | What it does |
|---|---|
| `run.mjs` | Calls every tool it safely can in a throwaway public document, then deletes it (`--keep` to leave it). Known bugs are marked and print "(known bug)" / "(bug fixed?)". Exits 1 on an unexpected failure. |
| `bench.mjs` | Builds the 31-feature reference bracket and prints tool calls, reply bytes, Onshape requests and time; `--record "label"` appends a row to `docs/BENCHMARK.md`. |
| `tooltable.mjs` | Turns `PROBE_LOG` files into the tool table in `docs/ACTION_PLAN.md` §9. |
| `lib.mjs` | The shared client: times each call, measures its reply, counts Onshape requests, watches the rate limit. |

## Credentials
They use whatever the server resolves: `ONSHAPE_ACCESS_KEY` / `ONSHAPE_SECRET_KEY`, the keychain, or the config
file. In the Claude cloud environment "Onshape CAD" the key is a network secret the proxy adds, so run them with
placeholders:

```bash
NODE_USE_ENV_PROXY=1 ONSHAPE_ACCESS_KEY=proxy-injected ONSHAPE_SECRET_KEY=proxy-injected ONSHAPE_MCP_AUTO_LOGIN=0 PROBE_LOG=probe.jsonl node scripts/probe/run.mjs
```

## The rate limit
Onshape limits API requests per account. On 2026-12-02 the free account ran out after about 1,300 requests in a
day of testing, and modelling writes then answered 429 with `Retry-After` ≈ 84,000 s (about 23½ hours); reads and
deletes still worked. `run.mjs` needs about 220 requests and `bench.mjs` about 75. `lib.mjs` stops a run as soon as
Onshape asks for a wait longer than `PROBE_MAX_WAIT_S` (120 s) and prints what it got through.
