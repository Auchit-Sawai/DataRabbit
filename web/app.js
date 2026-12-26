const DATA_ROOT = new URL("./data/", window.location.href);
const state = { catalog: null, coverage: null, rows: [] };
const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const dateLabel = (value) => value ? new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "—";

async function getJson(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${url.pathname} (${response.status})`);
  return response.json();
}

function setMetric(id, value) { byId(id).textContent = value; }

function fillSelect(id, values, labelFor = (value) => value) {
  const select = byId(id);
  const first = select.options[0];
  select.replaceChildren(first);
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = labelFor(value);
    select.append(option);
  }
}

function populateFilters() {
  const items = state.catalog.datasets;
  const countries = new Map(items.map((item) => [item.country_code || item.country_name, item.country_name || item.country_code || "Unspecified area"]));
  const sources = new Map((state.coverage.source_registry || []).map((item) => [item.source_id, item.name]));
  fillSelect("filter-country", [...countries.keys()].filter(Boolean).sort(), (value) => countries.get(value));
  fillSelect("filter-source", [...new Set(items.map((item) => item.source_id).filter(Boolean))].sort(), (value) => sources.get(value) || value);
  fillSelect("filter-category", [...new Set(items.map((item) => item.rate_category).filter(Boolean))].sort());
  fillSelect("filter-series", [...new Set(items.map((item) => item.rate_identifier).filter(Boolean))].sort(), (value) => {
    const match = items.find((item) => item.rate_identifier === value);
    return match?.rate_name ? `${match.rate_name} (${value})` : value;
  });
}

function updateSummary() {
  const summary = state.coverage.confirmed_coverage;
  setMetric("metric-observations", number.format(summary.observation_count));
  setMetric("metric-countries", number.format(summary.geographic_area_count ?? summary.country_count));
  setMetric("metric-categories", number.format(summary.rate_categories.length));
  const latest = state.catalog.datasets.reduce((max, item) => item.latest_date && item.latest_date > max ? item.latest_date : max, "");
  setMetric("metric-latest", latest ? dateLabel(latest) : "None yet");
  setMetric("metric-latest-label", latest ? "latest saved observation" : "no observations committed");
  const areaCount = summary.geographic_area_count ?? summary.country_count;
  byId("snapshot-note").textContent = latest
    ? `${number.format(summary.observation_count)} saved observations across ${number.format(areaCount)} countries or areas. Latest date: ${dateLabel(latest)}.`
    : "The source register is ready. No observations have been cleared and committed yet, so the chart and coverage totals remain empty.";
  byId("data-status").textContent = latest ? "Repository snapshot" : "No saved observations";
  document.querySelector(".status-dot").classList.toggle("ready", Boolean(latest));
}

function renderSources() {
  const host = byId("source-list");
  host.replaceChildren();
  for (const source of state.coverage.source_registry || []) {
    const row = document.createElement("div");
    row.className = "source-row";
    for (const [className, text] of [
      ["source-name", source.name || source.source_id],
      ["source-state", source.status || "registered"],
      ["source-count", `${number.format(source.observations || 0)} rows`],
      ["source-rights", source.redistribution_status || "review pending"],
    ]) {
      const cell = document.createElement("span");
      cell.className = className;
      cell.textContent = text;
      row.append(cell);
    }
    host.append(row);
  }
}

function selectedDatasets() {
  const country = byId("filter-country").value;
  const source = byId("filter-source").value;
  const category = byId("filter-category").value;
  const series = byId("filter-series").value;
  const from = byId("filter-from").value;
  const to = byId("filter-to").value;
  return state.catalog.datasets.filter((item) =>
    (!country || (item.country_code || item.country_name) === country) &&
    (!source || item.source_id === source) &&
    (!category || item.rate_category === category) &&
    (!series || item.rate_identifier === series) &&
    (!from || !item.latest_date || item.latest_date >= from) &&
    (!to || !item.first_date || item.first_date <= to));
}

async function loadRows() {
  const datasets = selectedDatasets();
  const paths = datasets.map((dataset) => dataset.path);
  if (paths.some((path) => typeof path !== "string" || path.split("/").includes("..") || !/^[\w./-]+$/.test(path))) {
    throw new Error("The data catalog contains an invalid dataset path.");
  }
  const bundles = await Promise.all(paths.map((path) => getJson(new URL(path, DATA_ROOT))));
  const from = byId("filter-from").value;
  const to = byId("filter-to").value;
  state.rows = bundles.flat().filter((row) => row && typeof row.rate_value === "number" &&
    (!from || row.observation_date >= from) && (!to || row.observation_date <= to))
    .sort((a, b) => a.observation_date.localeCompare(b.observation_date));
  renderAnalysis();
}

function renderAnalysis() {
  const rows = state.rows;
  byId("chart-count").textContent = `${number.format(rows.length)} ${rows.length === 1 ? "point" : "points"}`;
  byId("table-count").textContent = `${number.format(rows.length)} ${rows.length === 1 ? "row" : "rows"}`;
  byId("download-csv").disabled = rows.length === 0;
  renderChart(rows);
  renderMetrics(rows);
  renderTable(rows);
}

function renderMetrics(rows) {
  if (!rows.length) {
    setMetric("selected-latest", "—"); setMetric("selected-latest-detail", "Choose a series with saved data");
    setMetric("selected-average", "—"); setMetric("selected-range", "—"); setMetric("selected-range-detail", "Minimum to maximum");
    return;
  }
  const latest = rows[rows.length - 1];
  const values = rows.map((row) => row.rate_value);
  setMetric("selected-latest", `${number.format(latest.rate_value)}%`);
  setMetric("selected-latest-detail", `${latest.rate_name || latest.rate_identifier} · ${dateLabel(latest.observation_date)}`);
  setMetric("selected-average", `${number.format(values.reduce((sum, value) => sum + value, 0) / values.length)}%`);
  const low = Math.min(...values); const high = Math.max(...values);
  setMetric("selected-range", `${number.format(low)}–${number.format(high)}%`);
  setMetric("selected-range-detail", `${number.format(high - low)} percentage points across ${number.format(values.length)} observations`);
}

function renderChart(rows) {
  const svg = byId("rate-chart"); const empty = byId("chart-empty"); const legend = byId("chart-legend");
  svg.replaceChildren(); legend.replaceChildren();
  if (!rows.length) { svg.hidden = true; empty.hidden = false; return; }
  svg.hidden = false; empty.hidden = true;
  const width = 760; const height = 235; const pad = { top: 14, right: 15, bottom: 30, left: 48 };
  const plotW = width - pad.left - pad.right; const plotH = height - pad.top - pad.bottom;
  const minDate = Math.min(...rows.map((row) => Date.parse(`${row.observation_date}T00:00:00Z`)));
  const maxDate = Math.max(...rows.map((row) => Date.parse(`${row.observation_date}T00:00:00Z`)));
  const values = rows.map((row) => row.rate_value); let min = Math.min(...values); let max = Math.max(...values);
  if (min === max) { min -= 0.5; max += 0.5; }
  const padVal = (max - min) * 0.1; min -= padVal; max += padVal;
  const x = (row) => pad.left + (maxDate === minDate ? 0.5 : (Date.parse(`${row.observation_date}T00:00:00Z`) - minDate) / (maxDate - minDate)) * plotW;
  const y = (value) => pad.top + ((max - value) / (max - min)) * plotH;
  const make = (tag, attrs, text = "") => { const node = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value); if (text) node.textContent = text; return node; };
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  for (let tick = 0; tick <= 4; tick++) { const val = max - (max - min) * tick / 4; const yy = y(val); svg.append(make("line", { x1: pad.left, x2: width - pad.right, y1: yy, y2: yy, class: "grid-line" })); svg.append(make("text", { x: pad.left - 9, y: yy + 3, "text-anchor": "end", class: "axis-label" }, `${number.format(val)}%`)); }
  const groups = new Map();
  for (const row of rows) { const key = `${row.country_code || row.country_name || "Area"} · ${row.source_id} · ${row.rate_identifier || row.rate_name}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(row); }
  const colors = ["#64863d", "#d8794e", "#3e7890", "#9a6eae", "#c49a3a", "#527064", "#d15b6a", "#5d6bc0", "#a77746", "#3f9588", "#829338", "#7d7371"];
  let index = 0;
  for (const [name, points] of groups) {
    const color = colors[index % colors.length]; index++;
    const path = points.map((row, i) => `${i ? "L" : "M"}${x(row).toFixed(2)},${y(row.rate_value).toFixed(2)}`).join(" ");
    svg.append(make("path", { d: path, fill: "none", stroke: color, "stroke-width": "2.3", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    for (const row of points) svg.append(make("circle", { cx: x(row), cy: y(row.rate_value), r: points.length < 30 ? 3 : 1.7, fill: color }));
    if (index <= 8) { const item = document.createElement("span"); item.className = "legend-item"; item.style.setProperty("--swatch", color); item.innerHTML = "<i></i>"; item.append(document.createTextNode(name)); legend.append(item); }
  }
  if (groups.size > 8) { const more = document.createElement("span"); more.className = "legend-item"; more.textContent = `+${groups.size - 8} more`; legend.append(more); }
  svg.append(make("text", { x: pad.left, y: height - 5, class: "axis-label" }, dateLabel(new Date(minDate).toISOString().slice(0, 10))));
  svg.append(make("text", { x: width - pad.right, y: height - 5, "text-anchor": "end", class: "axis-label" }, dateLabel(new Date(maxDate).toISOString().slice(0, 10))));
}

function renderTable(rows) {
  const body = byId("observations-body"); body.replaceChildren();
  const newest = [...rows].sort((a, b) => b.observation_date.localeCompare(a.observation_date));
  if (!newest.length) { const tr = document.createElement("tr"); const td = document.createElement("td"); td.colSpan = 5; td.className = "empty-table"; td.textContent = "No saved observations match these filters."; tr.append(td); body.append(tr); byId("table-limit").textContent = ""; return; }
  for (const row of newest.slice(0, 100)) {
    const tr = document.createElement("tr");
    const cells = [dateLabel(row.observation_date), row.country_name || row.country_code || "Unspecified area", `${number.format(row.rate_value)}${row.unit === "percent" ? "%" : ` ${row.unit || ""}`}`.trim(), row.rate_name || row.rate_identifier || "—", row.source_name || row.source_id || "—"];
    cells.forEach((value, index) => { const td = document.createElement("td"); td.textContent = value; if (index === 0) td.className = "date-cell"; if (index === 2) td.className = "rate-value"; tr.append(td); });
    body.append(tr);
  }
  byId("table-limit").textContent = newest.length > 100 ? `Showing the latest 100 of ${number.format(newest.length)} filtered observations. Download CSV for the full selection.` : "";
}

function downloadCsv() {
  const columns = ["observation_date", "country_name", "country_code", "rate_name", "rate_identifier", "rate_value", "unit", "currency", "source_name", "source_id", "source_series_id", "source_url"];
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const csv = [columns.join(","), ...state.rows.map((row) => columns.map((key) => quote(row[key])).join(","))].join("\r\n");
  const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); link.download = "datarabbit-filtered-rates.csv"; link.click(); URL.revokeObjectURL(link.href);
}

async function refresh() {
  try { await loadRows(); }
  catch (error) { byId("chart-empty").hidden = false; byId("chart-empty").querySelector("strong").textContent = "Could not load this selection"; byId("chart-empty").querySelector("p").textContent = error.message; byId("rate-chart").hidden = true; }
}

async function start() {
  try {
    [state.catalog, state.coverage] = await Promise.all([getJson(new URL("catalog.json", DATA_ROOT)), getJson(new URL("coverage.json", DATA_ROOT))]);
    updateSummary(); renderSources(); populateFilters();
    for (const id of ["filter-country", "filter-source", "filter-category", "filter-series", "filter-from", "filter-to"]) byId(id).addEventListener("change", refresh);
    byId("download-csv").addEventListener("click", downloadCsv);
    await refresh();
  } catch (error) {
    byId("data-status").textContent = "Data feed unavailable";
    byId("chart-empty").querySelector("strong").textContent = "Could not load the data index";
    byId("chart-empty").querySelector("p").textContent = `${error.message}. The dashboard needs its published JSON files.`;
    const list = byId("source-list"); list.replaceChildren(); const note = document.createElement("p"); note.className = "loading-note"; note.textContent = "Source register is temporarily unavailable."; list.append(note);
  }
}

start();
