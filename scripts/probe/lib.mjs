/** The live probe's client: the server from ../../dist, driven over MCP the way Claude drives it.
 *
 * Every tool call is timed, its reply measured, and the Onshape HTTP requests it caused counted
 * (by wrapping fetch). Each call is printed and, with PROBE_LOG set, appended to a JSONL log. */

import { appendFileSync } from "node:fs";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { createServer } from "../../dist/server.js";

/** Longer Onshape waits than this (seconds) stop the run: probes and benchmarks would only time out. */
const MAX_WAIT_S = Number(process.env.PROBE_MAX_WAIT_S) || 120;

let onshapeRequests = 0;
/** Onshape's request budget (X-Rate-Limit-Remaining) as last seen, and how often it answered 429. */
export const rate = { remaining: null, throttled: 0, lastRetryAfter: null };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const onshape = /onshape\.com/.test(url);
  if (onshape) onshapeRequests += 1;
  const response = await realFetch(input, init);
  if (onshape) {
    const left = response.headers.get("x-rate-limit-remaining");
    if (left !== null) rate.remaining = Number(left);
    if (response.status === 429) {
      rate.throttled += 1;
      rate.lastRetryAfter = response.headers.get("retry-after");
      const wait = Number(rate.lastRetryAfter);
      const method = init?.method ?? (typeof input === "object" && input.method) ?? "GET";
      console.log(`   ⚠ Onshape answered 429 (rate limited) to ${method} ${url.replace(/^https:\/\/[^/]+/, "")}; Retry-After: ${rate.lastRetryAfter ?? "none"}`);
      // A wait of hours means the account's API allowance is used up: stop instead of timing out call after call.
      if (Number.isFinite(wait) && wait > MAX_WAIT_S) {
        console.log(`\nStopping: Onshape's API allowance is used up for about ${(wait / 3600).toFixed(1)} h (Retry-After ${wait} s).`);
        console.log(`So far: ${summary()}.`);
        process.exit(2);
      }
    }
  }
  return response;
};

export const totals = { calls: 0, failed: 0, bytes: 0, ms: 0, onshape: 0 };

const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
export const client = new Client({ name: "probe", version: "0" });
await Promise.all([createServer().connect(serverTransport), client.connect(clientTransport)]);

/** Call a tool; returns its `result` on success, null on failure. `expectFail` marks a known bug. */
export async function call(group, name, args = {}, note = "", { expectFail = false } = {}) {
  const before = onshapeRequests;
  const t0 = performance.now();
  let res;
  let thrown;
  try {
    res = await client.callTool({ name, arguments: args });
  } catch (error) {
    thrown = error;
  }
  const ms = Math.round(performance.now() - t0);
  const text = res?.content?.find((p) => p.type === "text")?.text ?? "";
  const images = res?.content?.filter((p) => p.type === "image").length ?? 0;
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    // Not JSON: keep the text for the error line.
  }
  const ok = !thrown && !res?.isError;
  const row = {
    group, name, note, ok, ms, bytes: text.length, images, onshape: onshapeRequests - before,
    ...(ok ? {} : { error: String(thrown ?? payload.error ?? text).slice(0, 300) }),
    ...(expectFail ? { expectFail: true } : {}),
  };
  totals.calls += 1;
  totals.failed += ok ? 0 : 1;
  totals.bytes += text.length;
  totals.ms += ms;
  totals.onshape += row.onshape;
  if (process.env.PROBE_LOG) appendFileSync(process.env.PROBE_LOG, JSON.stringify(row) + "\n");
  const mark = ok ? (expectFail ? "✔ (bug fixed?)" : "✔") : expectFail ? "✖ (known bug)" : "✖";
  console.log(`${mark} [${group}] ${name}${note ? ` (${note})` : ""} ${ms}ms ${text.length}B ${row.onshape} req${images ? ` +${images}img` : ""}${ok ? "" : ` :: ${row.error}`}`);
  return ok ? (payload.result ?? payload) : null;
}

export const summary = () =>
  `${totals.calls} calls, ${totals.failed} failed, ${totals.bytes} reply bytes, ${totals.onshape} Onshape requests, ${totals.ms} ms in tools; ` +
  `rate limit: ${rate.throttled} × 429, ${rate.remaining ?? "?"} requests left in the window`;
