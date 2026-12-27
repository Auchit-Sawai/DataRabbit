import { DAY, lastAtOrBefore, toTime } from "./util.js";

const cache = new Map();

/** Fetch JSON, trying again twice if the connection drops. */
async function request(url, tries = 3) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return await response.json();
  } catch (error) {
    if (tries <= 1) throw error;
    await new Promise((resolve) => setTimeout(resolve, 400));
    return request(url, tries - 1);
  }
}
export function load(name) {
  if (!cache.has(name)) cache.set(name, request(name.startsWith("assets/") ? name : `data/${name}`).catch((error) => { cache.delete(name); throw error; }));
  return cache.get(name);
}
export const overview = () => load("app/overview.json");

const LABELS = {
  policy: "policy rate", inflation: "inflation", real: "real policy rate", mortgage: "mortgage rate", deposit: "savings rate",
  business: "business loan rate", gov10y: "10-year government yield",
};
export const GROUPS = {
  policy: "Policy rate", real: "Real policy rate", inflation: "Inflation", gov10y: "10-year yield", mortgage: "Mortgage",
  deposit: "Savings", business: "Business loan", curve: "Yield curve", gilt: "Gilt", overnight: "Overnight",
};
const FIXED = {
  "overnight/ESTR": "€STR overnight rate", "overnight/SONIA": "SONIA overnight rate",
  "gilt/5Y": "UK 5-year gilt yield", "gilt/10Y": "UK 10-year gilt yield", "gilt/20Y": "UK 20-year gilt yield",
};

/** Every line that can be charted: { id, name, group }. */
export async function catalogue() {
  const [{ names, economies }, index] = await Promise.all([overview(), load("v1/index.json")]);
  const list = [];
  for (const { id, category, area, columns } of index.series) {
    if (category === "curve") for (const tenor of columns.slice(1)) list.push({ id: `${id}:${tenor}`, name: `${area === "US" ? "US Treasury" : "Euro area AAA"} ${tenor}`, group: "curve" });
    else list.push({ id, name: FIXED[id] || `${names[area]} ${LABELS[category]}`, group: category });
  }
  for (const e of economies) if (e.real != null) list.push({ id: `real/${e.id}`, name: `${e.name} ${LABELS.real}`, group: "real" });
  const order = Object.keys(GROUPS);
  return list.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name));
}

const monthsFrom = (start, count) => {
  const [year, month] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => Date.UTC(year, month + i, 0));
};

/** One line as { x: [ms], y: [n], step }. */
export async function getLine(id) {
  const [group, rest] = id.split("/");
  if (group === "policy") {
    const [dates, values] = (await load("app/policy.json"))[rest];
    return { x: dates.map(toTime), y: values, step: true };
  }
  if (group === "inflation") {
    const { start, values } = (await load("app/inflation.json"))[rest];
    const x = monthsFrom(start, values.length), keep = x.map((_, i) => i).filter((i) => values[i] != null);
    return { x: keep.map((i) => x[i]), y: keep.map((i) => values[i]) };
  }
  if (group === "real") {
    const [p, cpi] = await Promise.all([getLine(`policy/${rest}`), getLine(`inflation/${rest}`)]);
    const x = [], y = []; let at = -1;
    cpi.x.forEach((time, i) => {
      while (at + 1 < p.x.length && p.x[at + 1] <= time) at++;
      if (at >= 0) { x.push(time); y.push(p.y[at] - cpi.y[i]); }
    });
    return { x, y };
  }
  if (group === "curve") {
    const [area, tenor] = rest.split(":"), curve = (await load("app/curves.json"))[area], column = curve.tenors.indexOf(tenor);
    const x = [], y = [];
    curve.rows.forEach((row, i) => { if (row[column] != null) { x.push(toTime(curve.dates[i])); y.push(row[column]); } });
    return { x, y };
  }
  const [dates, values] = (await load("app/lines.json"))[id];
  return { x: dates.map(toTime), y: values };
}
export const RANGES = [["1Y", "1Y"], ["5Y", "5Y"], ["10Y", "10Y"], ["25Y", "25Y"], ["ALL", "All"]];
export const MODES = [["level", "Level"], ["change", "Change"], ["spread", "Gap to first"]];

/** Read ids, range and mode from a link, ignoring anything unknown. */
export function readChoice(params, byId, fallback, max) {
  const pick = (options, value, other) => (options.some(([key]) => key === value) ? value : other);
  return { ids: [...new Set((params.get("s") || fallback).split(","))].filter((id) => byId[id]).slice(0, max), range: pick(RANGES, params.get("r"), "10Y"), mode: pick(MODES, params.get("m"), "level") };
}

/** Load the chosen lines and apply the period and measure. */
export async function prepare(ids, range, mode) {
  const lines = await Promise.all(ids.map(getLine)), base = lines[0];
  const to = Math.max(...lines.map((l) => l.x.at(-1)));
  const from = range === "ALL" ? Math.min(...lines.map((l) => l.x[0])) : to - parseInt(range, 10) * 365.25 * DAY;
  const series = ids.map((id, i) => {
    const { step } = lines[i];
    let { x, y } = lines[i];
    if (mode === "spread") {
      if (step && base.step) {
        // Two step series can move on different days, so measure the gap on both sets of dates.
        const all = [...new Set([...x, ...base.x])].sort((a, b) => a - b).filter((t) => t >= Math.max(x[0], base.x[0]));
        y = all.map((t) => y[lastAtOrBefore(x, t)] - base.y[lastAtOrBefore(base.x, t)]); x = all;
      } else {
        const kept = x.map((t, k) => [t, y[k], lastAtOrBefore(base.x, t)]).filter(([t, , b]) => b >= 0 && t - base.x.at(-1) < 40 * DAY);
        x = kept.map((k) => k[0]); y = kept.map(([, v, b]) => v - base.y[b]);
      }
    } else if (mode === "change") {
      const origin = y[Math.max(0, lastAtOrBefore(x, from))]; y = y.map((v) => v - origin);
    }
    return { id, x, y, step };
  }).filter((d, i) => d.x.length && !(mode === "spread" && i === 0 && ids.length > 1));
  return { from, to, series };
}
export const economyHref = (id) => `#economy-${id}`;
export const compareHref = (ids, range = "10Y") => `#compare?s=${ids.join(",")}&r=${range}`;
