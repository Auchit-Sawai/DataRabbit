import { catalogue, load, prepare, readChoice } from "./data.js";
import { lineChart } from "./chart.js";
import { h } from "./util.js";

const root = document.querySelector("main"), params = new URLSearchParams(location.search);
if (["light", "dark"].includes(params.get("theme"))) document.documentElement.dataset.theme = params.get("theme");
try {
  const [list, index] = await Promise.all([catalogue(), load("v1/index.json")]), byId = Object.fromEntries(list.map((x) => [x.id, x]));
  const { ids, range, mode } = readChoice(params, byId, "policy/US,policy/XM", 6);
  const { from, to, series } = await prepare(ids, range, mode);
  const lines = series.map((d) => ({ ...d, name: byId[d.id].name, color: `var(--s${ids.indexOf(d.id) + 1})` }));
  const source = (id) => { const key = id.startsWith("real/") ? id.replace("real/", "policy/") : id.split(":")[0]; return index.sources[index.series.find((x) => x.id === key).source].short; };
  const legend = h("div", { class: "legend" }, lines.map((d) => h("span", { class: "key", style: `--c:${d.color}` }, h("i"), d.name)), mode !== "level" && h("span", { class: "fine" }, mode === "change" ? "Change, points" : `Gap to ${byId[ids[0]].name}, points`));
  const credit = h("p", { class: "fine" }, `Source: ${[...new Set(ids.map(source))].join(", ")}. Chart: `, h("a", { href: `index.html#compare?s=${ids.join(",")}&r=${range}&m=${mode}`, target: "_blank", rel: "noopener" }, "DataRabbit"));
  root.replaceChildren(legend, credit);
  const height = Math.max(180, innerHeight - legend.offsetHeight - credit.offsetHeight - 50);
  root.insertBefore(lineChart({ series: lines, from, to, height, zero: mode !== "level", unit: mode === "level" ? "%" : "pts", label: `Line chart of ${lines.map((d) => d.name).join(", ")}` }), credit);
} catch (error) {
  console.error(error);
  root.replaceChildren(h("p", { class: "loading" }, "This chart did not load. ", h("a", { href: "index.html", target: "_blank", rel: "noopener" }, "Open DataRabbit")));
}
