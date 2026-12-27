import assert from "node:assert/strict";
import { test } from "node:test";
import { niceTicks } from "../../web/js/chart.js";
import { prepare, readChoice } from "../../web/js/data.js";
import { cycles } from "../../web/js/economy.js";
import { lastAtOrBefore, rate, toTime } from "../../web/js/util.js";
import { toggleWatched, watched } from "../../web/js/watchlist.js";

const FILES = {
  "data/app/policy.json": {
    US: [["2020-01-01", "2024-01-10", "2024-06-01"], [5, 4, 4]],
    GB: [["2020-01-01", "2024-02-20", "2024-06-01"], [3, 3.5, 3.5]],
  },
  "data/app/inflation.json": { US: { start: "2023-12", values: [2, null, 3] } },
};
globalThis.fetch = async (url) => ({ ok: url in FILES, status: url in FILES ? 200 : 404, json: async () => FILES[url] });

test("lastAtOrBefore finds the value in force", () => {
  assert.deepEqual([0, 1, 2, 9].map((t) => lastAtOrBefore([1, 2, 5], t)), [-1, 0, 1, 2]);
});

test("rates keep the precision a bank quotes", () => {
  assert.deepEqual([4, 4.125, -0.1].map(rate), ["4.00%", "4.125%", "−0.10%"]);
});

test("ticks cover the data in even steps", () => {
  const ticks = niceTicks(-0.3, 4.6);
  assert.ok(ticks[0] <= -0.3 && ticks.at(-1) >= 4.6);
  assert.equal(new Set(ticks.slice(1).map((t, i) => +(t - ticks[i]).toFixed(6))).size, 1);
});

test("cycles group moves in one direction and skip fixing noise", () => {
  const found = cycles(["a", "b", "c", "d", "e"], [1, 1.25, 1.5, 1.49, 1]);
  assert.deepEqual(found.map((c) => [c.up, c.from, c.to, c.count]), [[true, 1, 1.5, 2], [false, 1.49, 1, 1]]);
});

test("links with unknown values fall back safely", () => {
  const known = { "policy/US": {}, "policy/GB": {} };
  const choice = readChoice(new URLSearchParams("s=policy/US,policy/US,bad,policy/GB&r=99Y&m=nope"), known, "policy/US", 6);
  assert.deepEqual(choice, { ids: ["policy/US", "policy/GB"], range: "10Y", mode: "level" });
});

test("the gap between two policy rates moves on both banks' dates", async () => {
  const { series } = await prepare(["policy/US", "policy/GB"], "ALL", "spread");
  assert.equal(series.length, 1);
  assert.deepEqual(series[0].x, ["2020-01-01", "2024-01-10", "2024-02-20", "2024-06-01"].map(toTime));
  assert.deepEqual(series[0].y, [-2, -1, -0.5, -0.5]);
});

test("change starts from the rate in force when the period opens", async () => {
  const { series } = await prepare(["policy/US"], "1Y", "change");
  assert.deepEqual(series[0].y, [0, -1, -1]);
});

test("missing inflation months are left out, not filled", async () => {
  const { series } = await prepare(["inflation/US"], "ALL", "level");
  assert.deepEqual(series[0].y, [2, 3]);
});

test("the watchlist survives blocked or damaged storage", () => {
  delete globalThis.localStorage;
  assert.deepEqual(watched(), []);
  assert.equal(toggleWatched("US"), false);
  const store = { watchlist: "not json" };
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  assert.deepEqual(watched(), []);
  assert.equal(toggleWatched("US"), true);
  assert.equal(toggleWatched("US"), false);
});
