import { GROUPS, compareHref, economyHref, getLine, load, overview } from "./data.js";
import { lineChart } from "./chart.js";
import { ARROWS, DAY, STANCES, fmtDate, h, num, pct, pp, rate, seg, tone } from "./util.js";
import { star } from "./watchlist.js";

/** Consecutive moves in one direction form a cycle. */
export function cycles(dates, values) {
  const out = [];
  for (let i = 1; i < dates.length; i++) {
    const move = values[i] - values[i - 1];
    if (Math.abs(move) < 0.05) continue;
    const up = move > 0, last = out.at(-1);
    if (last && last.up === up) { last.end = dates[i]; last.to = values[i]; last.count++; } else out.push({ up, start: dates[i], end: dates[i], from: values[i - 1], to: values[i], count: 1 });
  }
  return out;
}

export async function economy(root, params, id) {
  const [data, index, policy] = await Promise.all([overview(), load("v1/index.json"), load("app/policy.json")]);
  const { names, economies, euro } = data, member = euro.includes(id), key = member ? "XM" : id, e = economies.find((x) => x.id === key);
  if (!e) { root.replaceChildren(h("p", { class: "loading" }, "There is no current policy rate for this economy. ", h("a", { href: "#world" }, "Back to the overview"))); return; }
  const cpiId = index.series.some((x) => x.id === `inflation/${id}`) ? `inflation/${id}` : null;
  const [rateLine, cpiLine] = await Promise.all([getLine(`policy/${key}`), cpiId && getLine(cpiId)]);
  let years = "20";
  const chart = h("div");
  const draw = () => {
    const to = rateLine.x.at(-1), from = years === "all" ? rateLine.x[0] : Math.max(rateLine.x[0], to - years * 365.25 * DAY);
    chart.replaceChildren(lineChart({ height: 380, from, to: Math.max(to, cpiLine?.x.at(-1) || 0), zero: true, label: `${names[id]} policy rate and inflation`, series: [{ name: "Policy rate", color: "var(--s1)", ...rateLine }, ...(cpiLine ? [{ name: "Inflation", color: "var(--s2)", ...cpiLine }] : [])] }));
  };
  const note = index.series.find((x) => x.id === `policy/${key}`)?.note;
  const [dates, values] = policy[key], all = cycles(dates, values), recent = all.slice(-7).reverse();
  const cpi = cpiLine && cpiLine.y.at(-1), related = index.series.filter((x) => x.area === id || (member && x.id === "policy/XM"));
  const choices = [...economies.map((x) => x.id), ...euro].sort((a, b) => names[a].localeCompare(names[b]));
  root.replaceChildren(
    h("header", { class: "page-head" }, h("div", {}, h("h1", {}, names[id]), h("p", {}, member ? "Uses the euro. The European Central Bank sets the policy rate." : `${e.bank}, ${e.currency}.`)),
      h("div", { class: "controls" }, star(key, names[key], { text: true }), h("a", { class: "btn", href: `rates/${data.slugs[id]}/index.html` }, "Summary page"), h("label", { class: "controls" }, h("span", { class: "small muted" }, "Economy"), h("select", { class: "field", id: "economy-select", onchange: (ev) => { location.hash = economyHref(ev.target.value).slice(1); } }, choices.map((c) => h("option", { value: c, selected: c === id }, names[c])))))),
    h("section", { class: "card eco" }, h("div", {}, h("div", { class: "big" }, rate(e.rate)), h("p", { class: "pill", style: "margin-top:10px" }, h("span", { class: `arrow ${e.stance}`, "aria-hidden": "true" }, ARROWS[e.stance]), `${STANCES[e.stance]}${e.move ? `. Last moved ${pp(e.move.to - e.move.from)} on ${fmtDate(e.move.date)}` : ""}`)),
      h("dl", { class: "facts" }, [["12-month change", `${pp(e.change12m)} pts`], ["Inflation", cpi == null ? "n/a" : `${pct(cpi)} (${fmtDate(new Date(cpiLine.x.at(-1)).toISOString().slice(0, 7))})`],
        [member ? "ECB rate after local inflation" : "After inflation", cpi == null || (!member && e.real == null) ? "n/a" : pct(e.rate - cpi)], ["20-year rank", `At or above ${e.rank20y}% of month-ends`], ["Policy rate data runs to", fmtDate(e.date)]].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))))),
    h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Policy rate and inflation"), h("div", { class: "legend", style: "margin-top:8px" }, h("span", { class: "key", style: "--c:var(--s1)" }, h("i"), "Policy rate"), cpiLine && h("span", { class: "key", style: "--c:var(--s2)" }, h("i"), "Inflation, year on year"))),
      seg("Period", [["5", "5Y"], ["20", "20Y"], ...(dates[0] < `${new Date().getUTCFullYear() - 40}` ? [["40", "40Y"]] : []), ["all", `Since ${dates[0].slice(0, 4)}`]], years, (v) => { years = v; draw(); })), chart, note && h("p", { class: "fine", style: "margin-top:10px" }, note)),
    h("div", { class: "halves" },
      h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Rate cycles"), h("p", {}, "Moves in the same direction, grouped."))), h("div", { class: "scroll" }, h("table", {},
        h("thead", {}, h("tr", {}, ["Period", "From", "To", "Moves", "Total"].map((t) => h("th", {}, t)))),
        h("tbody", {}, recent.map((c) => h("tr", {}, h("td", {}, h("span", { class: "pill" }, h("span", { class: `arrow ${c.up ? "hiking" : "cutting"}`, "aria-label": c.up ? "Raising" : "Cutting" }, c.up ? "▲" : "▼"), c.start.slice(0, 7) === c.end.slice(0, 7) ? fmtDate(c.start.slice(0, 7)) : `${fmtDate(c.start.slice(0, 7))} to ${fmtDate(c.end.slice(0, 7))}`)), h("td", {}, rate(c.from)), h("td", {}, rate(c.to)), h("td", {}, c.count), h("td", { class: tone(c.to - c.from) }, pp(c.to - c.from)))))))),
      h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, `Series for ${names[id]}`), h("p", {}, "Chart a series, or take the file."))), h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Series", "Since", "Latest", ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, related.map((x) => h("tr", {}, h("td", {}, h("a", { href: compareHref([x.category === "curve" ? `${x.id}:10Y` : x.id], "ALL") }, member && x.category === "policy" ? (x.area === "XM" ? "ECB policy rate" : "National policy rate") : GROUPS[x.category]), x.category === "gilt" || x.category === "overnight" ? ` ${x.id.split("/")[1]}` : ""), h("td", {}, x.first.slice(0, 4)), h("td", {}, fmtDate(x.last)), h("td", {}, h("a", { href: `data/v1/series/${x.id}.csv`, download: `${x.id.replace("/", "-")}.csv` }, "CSV"))))))))));
  draw();
}
