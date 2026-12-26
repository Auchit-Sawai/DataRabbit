const DATA_ROOT = new URL("./data/", window.location.href);
const state = { catalog: null, coverage: null, allRows: [], rows: [] };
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

function seriesKey(item) {
  return [item.source_id || "", item.country_code || item.country_name || "", item.rate_identifier || item.rate_name || ""].join("|");
}

function populateFilters() {
  const items = state.catalog.datasets;
  const countries = new Map(items.map((item) => [item.country_code || item.country_name, item.country_name || item.country_code || "Unspecified area"]));
  const sources = new Map((state.coverage.source_registry || []).map((item) => [item.source_id, item.name]));
  fillSelect("filter-country", [...countries.keys()].filter(Boolean).sort(), (value) => countries.get(value));
  fillSelect("filter-source", [...new Set(items.map((item) => item.source_id).filter(Boolean))].sort(), (value) => sources.get(value) || value);
  fillSelect("filter-category", [...new Set(items.map((item) => item.rate_category).filter(Boolean))].sort());
  const seriesItems = new Map();
  for (const row of state.allRows) if (!seriesItems.has(seriesKey(row))) seriesItems.set(seriesKey(row), row);
  const seriesKeys = [...seriesItems.keys()].sort((a, b) => {
    const labelA = [seriesItems.get(a).country_name, seriesItems.get(a).rate_name, seriesItems.get(a).source_name].join(" ");
    const labelB = [seriesItems.get(b).country_name, seriesItems.get(b).rate_name, seriesItems.get(b).source_name].join(" ");
    return labelA.localeCompare(labelB);
  });
  fillSelect("filter-series", seriesKeys, (key) => {
    const item = seriesItems.get(key);
    return [item.country_name || item.country_code, item.rate_name || item.rate_identifier, item.source_name || item.source_id].filter(Boolean).join(" / ");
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
    const identity = document.createElement("div");
    identity.className = "source-identity";
    const name = document.createElement("a");
    name.className = "source-name";
    name.textContent = source.name || source.source_id;
    name.href = source.official_website || source.api_docs || "#";
    name.target = "_blank";
    name.rel = "noreferrer";
    identity.append(name);
    const institution = document.createElement("small");
    institution.textContent = [source.institution, source.geographic_coverage].filter(Boolean).join(" · ");
    identity.append(institution);

    const status = document.createElement("span");
    status.className = "source-state";
    status.textContent = source.observations
      ? "Data published"
      : source.redistribution_status?.includes("review") || source.redistribution_status?.includes("pending")
        ? "Rights review"
        : source.status === "pending" ? "Pending research" : "Registered";

    const count = document.createElement("span");
    count.className = "source-count";
    count.textContent = `${number.format(source.observations || 0)} rows`;

    const rights = document.createElement("div");
    rights.className = "source-rights";
    const rightLabel = document.createElement("span");
    const rightsLabels = {
      allowed_with_attribution_unmodified: "Reuse allowed · attribution · unchanged",
      allowed_with_attribution: "Reuse allowed · attribution",
      allowed_with_attribution_subject_to_exclusions: "Reuse allowed · exclusions apply",
      allowed_by_series_after_exclusions_check: "Series checked · attribution required",
      review_each_indicator: "Indicator-level review required",
      review_each_series: "Series-level review required",
      review_terms_per_dataset: "Dataset terms review required",
      noncommercial_only_pending: "Non-commercial only · review required",
      pending_confirmation: "Permission confirmation required",
    };
    rightLabel.textContent = rightsLabels[source.redistribution_status] || "Terms review required";
    rights.append(rightLabel);
    if (source.license_url) {
      const terms = document.createElement("a");
      terms.className = "source-terms";
      terms.href = source.license_url;
      terms.target = "_blank";
      terms.rel = "noreferrer";
      terms.textContent = "Terms ↗";
      rights.append(terms);
    }
    row.append(identity, status, count, rights);
    host.append(row);
  }
}

async function loadCatalogRows() {
  const paths = [...new Set(state.catalog.datasets.map((dataset) => dataset.path))];
  if (paths.some((path) => typeof path !== "string" || path.split("/").includes("..") || !/^[\w./-]+$/.test(path))) {
    throw new Error("The data catalog contains an invalid dataset path.");
  }
  const bundles = await Promise.all(paths.map((path) => getJson(new URL(path, DATA_ROOT))));
  state.allRows = bundles.flat().filter((row) => row && typeof row.rate_value === "number");
}

function loadRows() {
  const country = byId("filter-country").value;
  const source = byId("filter-source").value;
  const category = byId("filter-category").value;
  const series = byId("filter-series").value;
  const from = byId("filter-from").value;
  const to = byId("filter-to").value;
  state.rows = state.allRows.filter((row) =>
    (!country || (row.country_code || row.country_name) === country) &&
    (!source || row.source_id === source) &&
    (!category || row.rate_category === category) &&
    (!series || seriesKey(row) === series) &&
    (!from || row.observation_date >= from) &&
    (!to || row.observation_date <= to))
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
    setMetric("selected-change", "—"); setMetric("selected-change-detail", "Change across the selected period");
    return;
  }
  const series = new Set(rows.map(seriesKey));
  if (series.size !== 1) {
    setMetric("selected-latest", "—"); setMetric("selected-latest-detail", "Choose one series for comparable statistics");
    setMetric("selected-average", "—"); setMetric("selected-range", "—"); setMetric("selected-range-detail", "Choose one series for comparable statistics");
    setMetric("selected-change", "—"); setMetric("selected-change-detail", "Choose one series for comparable statistics");
    return;
  }
  const latest = rows[rows.length - 1];
  const values = rows.map((row) => row.rate_value);
  setMetric("selected-latest", `${number.format(latest.rate_value)}%`);
  setMetric("selected-latest-detail", `${latest.rate_name || latest.rate_identifier} · ${dateLabel(latest.observation_date)}`);
  setMetric("selected-average", `${number.format(values.reduce((sum, value) => sum + value, 0) / values.length)}%`);
  let low = values[0]; let high = values[0];
  for (const value of values) { low = Math.min(low, value); high = Math.max(high, value); }
  setMetric("selected-range", `${number.format(low)}–${number.format(high)}%`);
  setMetric("selected-range-detail", `${number.format(high - low)} percentage points across ${number.format(values.length)} observations`);
  const change = latest.rate_value - rows[0].rate_value;
  setMetric("selected-change", `${change > 0 ? "+" : ""}${number.format(change)} pp`);
  setMetric("selected-change-detail", `Since ${dateLabel(rows[0].observation_date)}`);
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
  for (const row of rows) {
    const key = seriesKey(row);
    if (!groups.has(key)) groups.set(key, { label: [row.country_name || row.country_code, row.rate_name || row.rate_identifier].filter(Boolean).join(" / "), points: [] });
    groups.get(key).points.push(row);
  }
  const colors = ["#64863d", "#d8794e", "#3e7890", "#9a6eae", "#c49a3a", "#527064", "#d15b6a", "#5d6bc0", "#a77746", "#3f9588", "#829338", "#7d7371"];
  let index = 0;
  for (const group of groups.values()) {
    const { label: name, points } = group;
    points.sort((a, b) => a.observation_date.localeCompare(b.observation_date));
    const color = colors[index % colors.length]; index++;
    const path = points.map((row, i) => (i ? "L" : "M") + x(row).toFixed(2) + "," + y(row.rate_value).toFixed(2)).join(" ");
    svg.append(make("path", { d: path, fill: "none", stroke: color, "stroke-width": "2.3", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    if (points.length <= 160) {
      for (const row of points) {
        const marker = make("circle", { cx: x(row), cy: y(row.rate_value), r: 3, fill: color });
        marker.append(make("title", {}, dateLabel(row.observation_date) + " / " + number.format(row.rate_value) + "%"));
        svg.append(marker);
      }
    }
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
    cells.forEach((value, index) => {
      const td = document.createElement("td");
      if (index === 4 && row.source_url && /^https?:\/\//i.test(row.source_url)) {
        const link = document.createElement("a");
        link.href = row.source_url;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = value;
        td.append(link);
      } else td.textContent = value;
      if (index === 0) td.className = "date-cell";
      if (index === 2) td.className = "rate-value";
      tr.append(td);
    });
    body.append(tr);
  }
  byId("table-limit").textContent = newest.length > 100 ? `Showing the latest 100 of ${number.format(newest.length)} filtered observations. Download CSV for the full selection.` : "";
}

function downloadCsv() {
  const columns = ["observation_date", "country_name", "country_code", "rate_name", "rate_identifier", "rate_value", "unit", "currency", "source_name", "source_id", "source_series_id", "source_url"];
  const quote = (value) => {
    const text = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
    return "\"" + safe.replaceAll("\"", "\"\"") + "\"";
  };
  const csv = [columns.join(","), ...state.rows.map((row) => columns.map((key) => quote(row[key])).join(","))].join("\r\n");
  const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); link.download = "datarabbit-filtered-rates.csv"; link.click(); URL.revokeObjectURL(link.href);
}

function setDatePreset(preset) {
  const latest = state.catalog.datasets.reduce((max, item) => item.latest_date && item.latest_date > max ? item.latest_date : max, "");
  if (!latest || preset === "max") {
    byId("filter-from").value = "";
    byId("filter-to").value = "";
  } else {
    const end = new Date(latest + "T00:00:00Z");
    const years = preset === "1y" ? 1 : 3;
    const start = new Date(Date.UTC(end.getUTCFullYear() - years, end.getUTCMonth(), end.getUTCDate()));
    byId("filter-from").value = start.toISOString().slice(0, 10);
    byId("filter-to").value = latest;
  }
  for (const button of document.querySelectorAll("[data-range]")) {
    const active = button.dataset.range === preset;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
}

async function refresh() {
  try { await loadRows(); }
  catch (error) { byId("chart-empty").hidden = false; byId("chart-empty").querySelector("strong").textContent = "Could not load this selection"; byId("chart-empty").querySelector("p").textContent = error.message; byId("rate-chart").hidden = true; }
}

async function start() {
  try {
    [state.catalog, state.coverage] = await Promise.all([getJson(new URL("catalog.json", DATA_ROOT)), getJson(new URL("coverage.json", DATA_ROOT))]);
    updateSummary(); renderSources();
    await loadCatalogRows();
    populateFilters();
    for (const id of ["filter-country", "filter-source", "filter-category", "filter-series", "filter-from", "filter-to"]) byId(id).addEventListener("change", refresh);
    for (const id of ["filter-from", "filter-to"]) byId(id).addEventListener("change", () => {
      for (const button of document.querySelectorAll("[data-range]")) {
        button.classList.remove("active");
        button.setAttribute("aria-pressed", "false");
      }
    });
    for (const button of document.querySelectorAll("[data-range]")) button.addEventListener("click", () => {
      setDatePreset(button.dataset.range);
      refresh();
    });
    setDatePreset("3y");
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

