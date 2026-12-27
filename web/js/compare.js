import { GROUPS, catalogue, getLine } from "./data.js";
import { lineChart } from "./chart.js";
import { DAY, download, fmtDate, h, isoDay, lastAtOrBefore, num, pct, pp, rate, seg, tone } from "./util.js";

const MAX = 6;
const RANGES = [["1Y", "1Y"], ["5Y", "5Y"], ["10Y", "10Y"], ["25Y", "25Y"], ["ALL", "All"]];
const PRESETS = [
  ["Major policy rates", ["policy/US", "policy/XM", "policy/GB", "policy/JP"], "10Y", "level"],
  ["India: rate and inflation", ["policy/IN", "inflation/IN"], "25Y", "level"],
  ["US 2-year and 10-year", ["curve/US:2Y", "curve/US:10Y", "policy/US"], "25Y", "level"],
  ["Euro mortgage rates", ["mortgage/DE", "mortgage/FR", "mortgage/IT", "mortgage/ES"], "ALL", "level"],
  ["Yields over Germany", ["gov10y/DE", "gov10y/IT", "gov10y/FR", "gov10y/GR"], "25Y", "spread"],
  ["80 years of UK and US rates", ["policy/GB", "policy/US"], "ALL", "level"],
];

export async function compare(root, params) {
  const list = await catalogue(), byId = Object.fromEntries(list.map((x) => [x.id, x]));
  let ids = (params.get("s") || PRESETS[0][1].join(",")).split(",").filter((id) => byId[id]).slice(0, MAX);
  let range = RANGES.some(([k]) => k === params.get("r")) ? params.get("r") : "10Y";
  let mode = ["level", "change", "spread"].includes(params.get("m")) ? params.get("m") : "level";
  // A line keeps its colour while others come and go.
  const slots = new Map();
  const colorOf = (id) => {
    if (!slots.has(id)) { const used = new Set(slots.values()); slots.set(id, [1, 2, 3, 4, 5, 6].find((n) => !used.has(n))); }
    return `var(--s${slots.get(id)})`;
  };
  const top = h("div", { class: "controls" }), chips = h("div", { class: "chips" }), chart = h("div"), stats = h("div", { class: "scroll", style: "margin-top:16px" }), note = h("p", { class: "fine", style: "margin-top:10px" });
  let current = [];

  const link = () => `#compare?s=${ids.join(",")}&r=${range}&m=${mode}`;
  async function draw() {
    for (const id of [...slots.keys()]) if (!ids.includes(id)) slots.delete(id);
    if (location.hash.startsWith("#compare")) history.replaceState(null, "", link());
    chips.replaceChildren(...ids.map((id) => h("span", { class: "chip", style: `--c:${colorOf(id)}` }, h("i"), byId[id].name, h("button", { type: "button", "aria-label": `Remove ${byId[id].name}`, onclick: () => { ids = ids.filter((x) => x !== id); draw(); } }, "×"))));
    if (!ids.length) { chart.replaceChildren(h("p", { class: "loading" }, "Add a series to start.")); stats.replaceChildren(); note.textContent = ""; current = []; return; }
    const lines = await Promise.all(ids.map(getLine));
    const to = Math.max(...lines.map((l) => l.x.at(-1))), years = parseInt(range, 10);
    const from = range === "ALL" ? Math.min(...lines.map((l) => l.x[0])) : to - years * 365.25 * DAY;
    current = ids.map((id, i) => {
      const { step } = lines[i];
      let { x, y } = lines[i];
      const base = lines[0];
      if (mode === "spread") {
        const kept = x.map((t, k) => [t, y[k], lastAtOrBefore(base.x, t)]).filter(([t, , b]) => b >= 0 && t - base.x.at(-1) < 40 * DAY);
        // Two step series can move on different days, so test the spread on both sets of dates.
        if (step && base.step) { const all = [...new Set([...x, ...base.x])].sort((a, b) => a - b).filter((t) => t >= Math.max(x[0], base.x[0])); y = all.map((t) => y[lastAtOrBefore(x, t)] - base.y[lastAtOrBefore(base.x, t)]); x = all; }
        else { x = kept.map((k) => k[0]); y = kept.map(([, v, b]) => v - base.y[b]); }
      } else if (mode === "change") {
        const start = Math.max(0, lastAtOrBefore(x, from)), origin = y[start]; y = y.map((v) => v - origin);
      }
      return { id, name: byId[id].name, color: colorOf(id), x, y, step };
    }).filter((d, i) => d.x.length && !(mode === "spread" && i === 0 && ids.length > 1));
    chart.replaceChildren(lineChart({ series: current, from, to, height: 420, zero: mode !== "level", unit: mode === "level" ? "%" : "pts", label: `Line chart of ${current.map((c) => c.name).join(", ")}` }));
    note.textContent = { level: "Policy rates are drawn as steps because they hold between decisions.", change: "Change in percentage points since the start of the period, or since a series begins.", spread: `Gap to ${byId[ids[0]].name}, in percentage points.` }[mode];
    stats.replaceChildren(table(from, to));
  }
  function table(from, to) {
    return h("table", {}, h("thead", {}, h("tr", {}, ["Series", "Latest", "Date", "Change", "Low", "High"].map((t) => h("th", {}, t)))),
      h("tbody", {}, current.map((d) => {
        const start = Math.max(0, lastAtOrBefore(d.x, from)), stop = lastAtOrBefore(d.x, to), values = d.y.slice(start, stop + 1), show = mode !== "level" ? num : d.step ? rate : pct;
        if (!values.length) return null;
        const low = values.reduce((a, b) => Math.min(a, b)), high = values.reduce((a, b) => Math.max(a, b)), change = values.at(-1) - values[0];
        return h("tr", {}, h("td", {}, h("span", { class: "key", style: `--c:${d.color}` }, h("i"), d.name)), h("td", {}, h("b", {}, show(values.at(-1)))), h("td", { class: "muted" }, fmtDate(d.x[stop])), h("td", { class: tone(change) }, pp(change)), h("td", {}, show(low)), h("td", {}, show(high)));
      })));
  }
  function csv() {
    if (!current.length) return;
    const from = range === "ALL" ? -Infinity : Math.max(...current.map((d) => d.x.at(-1))) - parseInt(range, 10) * 365.25 * DAY;
    const maps = current.map((d) => new Map(d.x.map((t, i) => [t, d.y[i]])));
    const times = [...new Set(current.flatMap((d) => d.x))].filter((t) => t >= from).sort((a, b) => a - b);
    download("datarabbit-compare.csv", [["date", ...current.map((d) => `"${d.name}"`)].join(","), ...times.map((t) => [isoDay(t), ...maps.map((m) => m.get(t) ?? "")].join(","))].join("\n"));
  }
  const copy = h("button", { class: "btn", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(location.href); copy.textContent = "Link copied"; } catch { copy.textContent = "Copy it from the address bar"; } setTimeout(() => { copy.textContent = "Copy link"; }, 1800); } }, "Copy link");
  const settings = () => top.replaceChildren(
    picker(list, (id) => { if (!ids.includes(id) && ids.length < MAX) { ids.push(id); draw(); } }),
    seg("Period", RANGES, range, (v) => { range = v; draw(); }),
    seg("Measure", [["level", "Level"], ["change", "Change"], ["spread", "Gap to first"]], mode, (v) => { mode = v; draw(); }));
  settings();
  root.replaceChildren(
    h("header", { class: "page-head" }, h("div", {}, h("h1", {}, "Compare rates"), h("p", {}, `Put up to ${MAX} of ${list.length} series on one chart: policy rates, inflation, yields, mortgages and savings.`)),
      h("div", { class: "controls" }, copy, h("button", { class: "btn", type: "button", onclick: csv }, "Download CSV"))),
    h("div", { class: "presets", "aria-label": "Ready-made comparisons" }, PRESETS.map(([text, s, r, m]) => h("button", { type: "button", onclick: () => { ids = s.filter((id) => byId[id]); range = r; mode = m; slots.clear(); settings(); draw(); } }, text))),
    h("section", { class: "card" }, h("div", { style: "display:grid;gap:14px;margin-bottom:18px" }, top, chips), chart, note, stats));
  await draw();
}

function picker(list, add) {
  let active = 0, found = [];
  const menu = h("ul", { id: "series-options", role: "listbox", hidden: true });
  const input = h("input", { class: "field", id: "series-search", role: "combobox", "aria-expanded": "false", "aria-controls": "series-options", "aria-autocomplete": "list", placeholder: "Add a series, e.g. Brazil", "aria-label": "Add a series", autocomplete: "off" });
  const close = () => { menu.hidden = true; input.setAttribute("aria-expanded", "false"); };
  const choose = (item) => { if (item) { add(item.id); input.value = ""; close(); } };
  const draw = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    found = list.filter((x) => words.every((w) => `${x.name} ${GROUPS[x.group]}`.toLowerCase().includes(w))).slice(0, 60);
    active = Math.min(active, Math.max(0, found.length - 1));
    menu.replaceChildren(...(found.length ? found.map((x, i) => h("li", { role: "option", id: `option-${i}`, "aria-selected": String(i === active), onpointerdown: (e) => { e.preventDefault(); choose(x); } }, x.name, h("span", {}, GROUPS[x.group]))) : [h("li", {}, "Nothing matches that search.")]));
    input.setAttribute("aria-activedescendant", `option-${active}`); menu.hidden = false; input.setAttribute("aria-expanded", "true");
  };
  input.addEventListener("focus", draw); input.addEventListener("input", () => { active = 0; draw(); }); input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Enter") { e.preventDefault(); choose(found[active]); }
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move) { e.preventDefault(); active = (active + move + found.length) % (found.length || 1); draw(); menu.children[active]?.scrollIntoView({ block: "nearest" }); }
  });
  return h("div", { class: "picker" }, input, menu);
}
