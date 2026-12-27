import { load } from "./data.js";
import { lineChart, niceTicks, watch } from "./chart.js";
import { fmtDate, h, hideTip, isoDay, lastAtOrBefore, num, pct, pp, s, seg, showTip, toTime } from "./util.js";

const YEARS = (tenor) => parseInt(tenor, 10) / (tenor.endsWith("M") ? 12 : 1);
const MARKETS = { US: ["US Treasuries", "Par yields published by the US Treasury each business day since 1990."], XM: ["Euro area AAA", "Spot rates the ECB estimates from AAA-rated euro area government bonds, since 2004."] };

export async function curves(root) {
  const data = await load("app/curves.json");
  let market = "US", short = "2Y", at = data.US.dates.length - 1, timer;
  const plot = h("div", { class: "chart" }), facts = h("dl", { class: "facts" }), history = h("div"), date = h("output", { for: "curve-date" }), blurb = h("p");
  const slider = h("input", { type: "range", id: "curve-date", min: 0, "aria-label": "Curve date", oninput: () => { stop(); at = +slider.value; draw(); } });
  const play = h("button", { class: "btn", type: "button", onclick: () => (timer ? stop() : start()) }, "Play");
  const stop = () => { clearInterval(timer); timer = null; play.textContent = "Play"; };
  const start = () => {
    const last = data[market].dates.length - 1; if (at >= last) at = Math.max(0, last - 1250);
    play.textContent = "Pause";
    timer = setInterval(() => { if (!plot.isConnected) return stop(); at = Math.min(last, at + 5); draw(); if (at === last) stop(); }, 60);
  };
  let spreadChart;

  function draw() {
    const { dates, rows, tenors } = data[market], row = rows[at], wanted = isoDay(toTime(dates[at]) - 365.25 * 864e5), back = lastAtOrBefore(dates, wanted);
    slider.max = dates.length - 1; slider.value = at; date.textContent = fmtDate(dates[at]); slider.setAttribute("aria-valuetext", fmtDate(dates[at]));
    const lines = [{ name: fmtDate(dates[at]), row, color: "var(--s1)" }];
    if (back >= 0) lines.unshift({ name: `A year earlier, ${fmtDate(dates[back])}`, row: rows[back], color: "var(--flat)", dash: true });
    shape(plot, tenors, lines);
    const get = (t) => row[tenors.indexOf(t)], gap = (a, b) => (get(a) == null || get(b) == null ? null : get(a) - get(b));
    const slope = gap("10Y", "2Y");
    facts.replaceChildren(...[["2-year", pct(get("2Y"))], ["10-year", pct(get("10Y"))], ["30-year", pct(get("30Y"))], ["10-year minus 2-year", slope == null ? "n/a" : `${pp(slope)} pts`], ["10-year minus 3-month", gap("10Y", "3M") == null ? "n/a" : `${pp(gap("10Y", "3M"))} pts`],
      ["Shape", slope == null ? "n/a" : slope < 0 ? "Inverted" : slope < 0.25 ? "Flat" : "Upward"]].map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
    spreadChart?.setMark(toTime(dates[at]));
  }
  function drawHistory() {
    const { dates, rows, tenors } = data[market], a = tenors.indexOf("10Y"), b = tenors.indexOf(short), x = [], y = [];
    rows.forEach((r, i) => { if (r[a] != null && r[b] != null) { x.push(toTime(dates[i])); y.push(r[a] - r[b]); } });
    const inverted = y.filter((v) => v < 0).length;
    spreadChart = lineChart({ series: [{ name: `10-year minus ${short === "2Y" ? "2-year" : "3-month"}`, color: "var(--s1)", x, y }], height: 260, unit: "pts", zero: true, shadeBelow: true, mark: toTime(dates[at]), label: "History of the yield curve slope", onpick: (time) => { stop(); at = Math.max(0, lastAtOrBefore(dates, isoDay(time))); draw(); } });
    history.replaceChildren(spreadChart, h("p", { class: "fine", style: "margin-top:8px" }, `Inverted on ${inverted.toLocaleString("en-US")} of ${y.length.toLocaleString("en-US")} business days (${num((100 * inverted) / y.length, 0)}%). Select any day to see its curve above.`));
  }
  const reset = () => { stop(); at = data[market].dates.length - 1; blurb.textContent = MARKETS[market][1]; draw(); drawHistory(); };
  root.replaceChildren(
    h("header", { class: "page-head" }, h("div", {}, h("h1", {}, "Yield curves"), blurb), seg("Market", Object.entries(MARKETS).map(([k, v]) => [k, v[0]]), market, (v) => { market = v; reset(); })),
    h("section", { class: "card split" }, h("div", {}, plot, h("div", { class: "slider" }, play, slider, date)), facts),
    h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Slope of the curve"), h("p", {}, "Below zero, short-term borrowing costs more than long-term.")), seg("Slope measure", [["2Y", "10Y minus 2Y"], ["3M", "10Y minus 3M"]], short, (v) => { short = v; drawHistory(); })), history));
  reset();
}

function shape(root, tenors, lines) {
  const draw = () => {
    const W = root.clientWidth; if (!W) return;
    const H = 336, left = 46, right = 20, max = Math.sqrt(30), X = (t) => left + (Math.sqrt(YEARS(t)) / max) * (W - left - right);
    const values = lines.flatMap((l) => l.row.filter((v) => v != null)), ticks = niceTicks(Math.floor(Math.min(...values)), Math.ceil(Math.max(...values)), 5);
    const Y = (v) => 14 + (1 - (v - ticks[0]) / (ticks.at(-1) - ticks[0])) * (H - 46), decimals = ticks.some((t) => t % 1) ? 1 : 0;
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": `Yield curve on ${lines.at(-1).name}` });
    for (const t of ticks) svg.append(s("line", { class: t ? "grid" : "zero", x1: left, x2: W - right, y1: Y(t), y2: Y(t) }), s("text", { x: left - 8, y: Y(t) + 4, "text-anchor": "end" }, `${num(t, decimals)}%`));
    let edge = -99; for (const t of tenors) if (X(t) - edge > 32) { svg.append(s("text", { x: X(t), y: H - 8, "text-anchor": "middle" }, t)); edge = X(t); }
    for (const l of lines) {
      const points = tenors.map((t, i) => [t, l.row[i]]).filter((p) => p[1] != null);
      svg.append(s("path", { class: "ln", style: `stroke:${l.color};stroke-width:${l.dash ? 2 : 2.5}`, "stroke-dasharray": l.dash && "5 4", d: points.map(([t, v], i) => `${i ? "L" : "M"}${X(t)},${Y(v)}`).join("") }));
      if (!l.dash) for (const [t, v] of points) svg.append(s("circle", { cx: X(t), cy: Y(v), r: 4, style: `fill:${l.color};stroke:var(--card);stroke-width:2` }));
    }
    const cross = s("line", { class: "cross", y1: 14, y2: H - 28, visibility: "hidden" }); svg.append(cross);
    svg.addEventListener("pointermove", (e) => {
      const px = e.clientX - svg.getBoundingClientRect().left, i = tenors.reduce((best, t, k) => (Math.abs(X(t) - px) < Math.abs(X(tenors[best]) - px) ? k : best), 0);
      cross.setAttribute("x1", X(tenors[i])); cross.setAttribute("x2", X(tenors[i])); cross.setAttribute("visibility", "visible");
      showTip(e, `${tenors[i]} maturity`, [...lines].reverse().map((l) => [pct(l.row[i]), l.name, l.color]));
    });
    svg.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); hideTip(); });
    const legend = h("div", { class: "legend", style: "padding-left:46px" }, [...lines].reverse().map((l) => h("span", { class: "key", style: `--c:${l.color}` }, h("i", { class: l.dash && "dash" }), l.name)));
    root.replaceChildren(legend, svg);
  };
  root.redraw = draw;
  if (!root.watched) { root.watched = true; watch(root, () => root.redraw()); }
  draw();
}
