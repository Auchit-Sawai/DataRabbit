import { GROUPS, load } from "./data.js";
import { fmtDate, h } from "./util.js";

const STATES = { current: "Current", late: "Late", ended: "Ended" };

export async function sources(root) {
  const { series, sources: publishers, totals, checked } = await load("v1/index.json");
  const base = new URL("data/v1/", location.href.split("#")[0]).href, body = h("tbody"), count = h("p", { "aria-live": "polite" });
  let query = "", group = "", state = "";
  const status = (id) => { const own = series.filter((x) => x.source === id && x.state !== "ended"), late = own.filter((x) => x.state === "late").length; return `${own.length - late} of ${own.length} live series current. `; };
  const draw = () => {
    const rows = series.filter((x) => (!group || x.category === group) && (!state || x.state === state) && `${x.name} ${x.source_series}`.toLowerCase().includes(query));
    count.textContent = `${rows.length} of ${series.length} series`;
    body.replaceChildren(...rows.map((x) => h("tr", {}, h("td", {}, h("span", { title: x.note }, x.name)), h("td", { class: "l" }, publishers[x.source].short), h("td", { class: "l muted" }, x.source_series), h("td", {}, x.frequency === "daily" ? "Daily" : "Monthly"), h("td", {}, x.observations.toLocaleString("en-US")), h("td", {}, fmtDate(x.first)), h("td", {}, fmtDate(x.last)), h("td", { class: "l" }, h("span", { class: `state ${x.state}` }, STATES[x.state])), h("td", {}, h("a", { href: `data/v1/series/${x.id}.csv`, download: `${x.id.replace("/", "-")}.csv` }, "CSV")))));
  };
  root.replaceChildren(
    h("header", { class: "page-head" }, h("div", {}, h("h1", {}, "Data and sources"), h("p", {}, `${totals.observations.toLocaleString("en-US")} published observations in ${totals.series} series, from ${totals.sources} official publishers. Each series lists the publisher's own code, so any value can be checked.`))),
    h("section", { class: "card src" }, Object.entries(publishers).map(([id, p]) => h("article", {}, h("h3", {}, h("a", { href: p.url }, p.name)), h("p", { class: "small" }, p.covers), h("p", { class: "small muted" }, p.terms, " ", h("a", { href: p.terms_url }, "Read the terms")), h("p", { class: "fine" }, status(id), checked[id] ? `Last checked ${fmtDate(checked[id].slice(0, 10))}` : "Not checked yet")))),
    h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Use the data in your own tools"), h("p", {}, "Static files with stable addresses. No key and no sign-up. They work in Excel, Python, R or a browser.")), h("a", { class: "btn", href: "docs.html" }, "Read the API guide")),
      h("pre", {}, `# The latest rate, inflation and direction for every central bank\n${base}latest.json\n\n# Every series, with its source code, dates and terms\n${base}index.json\n\n# One series in Python\nimport pandas as pd\nus = pd.read_csv("${base}series/policy/US.csv", parse_dates=["date"])`)),
    h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Series catalogue"), count), h("div", { class: "controls" },
      h("select", { class: "field", id: "catalogue-group", "aria-label": "Series type", onchange: (e) => { group = e.target.value; draw(); } }, h("option", { value: "" }, "All types"), [...new Set(series.map((x) => x.category))].map((c) => h("option", { value: c }, GROUPS[c]))),
      h("select", { class: "field", id: "catalogue-state", "aria-label": "Series status", onchange: (e) => { state = e.target.value; draw(); } }, h("option", { value: "" }, "Any status"), Object.entries(STATES).map(([key, text]) => h("option", { value: key }, `${text} (${series.filter((x) => x.state === key).length})`))),
      h("input", { class: "field", id: "catalogue-search", type: "search", placeholder: "Find a series", "aria-label": "Find a series", oninput: (e) => { query = e.target.value.trim().toLowerCase(); draw(); } }))),
      h("div", { class: "scroll", style: "max-height:560px;overflow-y:auto" }, h("table", {}, h("thead", {}, h("tr", {}, ["Series", "Source", "Source code", "Frequency", "Observations", "From", "To", "Status", ""].map((t, i) => h("th", { class: [1, 2, 7].includes(i) && "l" }, t)))), body))),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "How the numbers are worked out")), h("dl", { class: "defs" }, [
      ["Raising, cutting, on hold", "The direction of the last move of at least 0.05 points. No move in 183 days counts as on hold."],
      ["After inflation", "The policy rate minus the latest consumer price inflation, year on year. Left out when inflation is more than six months old."],
      ["Flat curve", "The 10-year yield is less than 0.25 points above the 2-year. Below zero the curve is inverted."],
      ["Policy rate files", "They keep the first value, each change and the latest value. The rate holds between rows, so the daily series can be rebuilt."],
      ["Current, late, ended", "Each series is compared with the newest one of its kind from the same publisher. Daily series are late after 45 days and monthly ones after two months. More than a year behind counts as ended."],
      ["Published values", "CSV files keep each value as published. Charts round to at most four decimals. Nothing is estimated or filled in."],
      ["Revisions", "When a publisher changes a past value, the old and new values are logged in the repository."],
      ["Map", "Boundaries are from Natural Earth and express no view on the status of any territory."]].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))))));
  draw();
}
