import { DAY, fmtDate, h, hideTip, isoDay, lastAtOrBefore, num, rate, s, showTip } from "./util.js";

export function niceTicks(min, max, count = 5) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((v) => v >= raw);
  const ticks = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.999; v += step) ticks.push(+v.toFixed(8));
  return ticks;
}

function timeTicks(from, to, width) {
  const count = Math.max(2, Math.floor(width / 90)), years = (to - from) / (365.25 * DAY);
  const start = new Date(from), out = [];
  if (years > count * 0.8) {
    const step = [1, 2, 5, 10, 20].find((v) => years / v <= count) || 25;
    for (let y = Math.ceil(start.getUTCFullYear() / step) * step; Date.UTC(y, 0, 1) <= to; y += step) out.push([Date.UTC(y, 0, 1), String(y)]);
  } else {
    const step = [1, 2, 3, 6, 12].find((v) => (years * 12) / v <= count) || 12;
    for (let m = Math.ceil(start.getUTCMonth() / step) * step; ; m += step) {
      const time = Date.UTC(start.getUTCFullYear(), m, 1);
      if (time > to) break;
      out.push([time, fmtDate(isoDay(time).slice(0, 7))]);
    }
  }
  return out.filter(([time]) => time >= from);
}

/** Keep the first, lowest, highest and last point per pixel, so spikes survive. */
function thin(points, width) {
  if (points.length < width * 3) return points;
  const size = points.length / width, out = [];
  for (let b = 0; b < width; b++) {
    const part = points.slice(Math.floor(b * size), Math.floor((b + 1) * size));
    if (!part.length) continue;
    let low = part[0], high = part[0];
    for (const p of part) { if (p[1] < low[1]) low = p; if (p[1] > high[1]) high = p; }
    out.push(...[...new Set([part[0], low, high, part.at(-1)])].sort((a, b2) => a[0] - b2[0]));
  }
  return out;
}

/**
 * Time-series line chart with a snapping crosshair and one tooltip for every series.
 * series: [{ name, color, x: [ms], y: [n], step, dash }]
 */
export function lineChart(options) {
  const { series, label, height = 340, unit = "%", digits = 2, zero = false, shadeBelow = false, ends = true, onpick, mark } = options;
  const root = h("div", { class: "chart" });
  const from = options.from ?? Math.min(...series.map((d) => d.x[0]));
  const to = options.to ?? Math.max(...series.map((d) => d.x.at(-1)));
  const read = (d, value) => (unit !== "%" ? num(value, digits) : d.step ? rate(value) : `${num(value, digits)}%`);
  let marker = mark, redrawMark = () => {};

  function draw() {
    const width = root.clientWidth;
    if (!width) return;
    const phone = width < 560;
    const pad = { top: 12, right: ends ? (phone ? 56 : 66) : 14, bottom: 28, left: 46 };
    const inner = width - pad.left - pad.right, tall = height - pad.top - pad.bottom;
    const visible = series.map((d) => {
      const start = Math.max(0, lastAtOrBefore(d.x, from)), stop = lastAtOrBefore(d.x, to) + 1;
      return { ...d, points: d.x.slice(start, stop).map((t, i) => [Math.max(t, from), d.y[start + i]]).filter((p) => p[1] != null) };
    });
    const values = visible.flatMap((d) => d.points.map((p) => p[1]));
    if (!values.length) { root.replaceChildren(h("p", { class: "loading" }, "No observations in this period. Choose a longer range.")); return; }
    let low = Math.min(...minmax(values)), high = Math.max(...minmax(values));
    if (zero) { low = Math.min(low, 0); high = Math.max(high, 0); }
    const ticks = niceTicks(low, high, phone ? 4 : 5), y0 = ticks[0], y1 = ticks.at(-1);
    const X = (t) => pad.left + ((t - from) / (to - from || 1)) * inner, Y = (v) => pad.top + (1 - (v - y0) / (y1 - y0)) * tall;
    const decimals = Math.max(...ticks.map((t) => (String(t).split(".")[1] || "").length));

    const svg = s("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "img", "aria-label": label, tabindex: 0 });
    for (const tick of ticks) svg.append(
      s("line", { class: Math.abs(tick) < 1e-9 ? "zero" : "grid", x1: pad.left, x2: width - pad.right, y1: Y(tick), y2: Y(tick) }),
      s("text", { x: pad.left - 8, y: Y(tick) + 4, "text-anchor": "end" }, num(tick, decimals) + (unit === "%" ? "%" : "")));
    for (const [time, text] of timeTicks(from, to, inner)) if (X(time) < width - pad.right - 8) svg.append(s("text", { x: X(time), y: height - 8, "text-anchor": X(time) < pad.left + 20 ? "start" : "middle" }, text));

    if (shadeBelow && y0 < 0) {
      const id = `below-${Math.random().toString(36).slice(2)}`;
      svg.append(s("clipPath", { id }, s("rect", { x: pad.left, y: Y(0), width: inner, height: Math.max(0, height - pad.bottom - Y(0)) })),
        s("path", { d: `${path(thin(visible[0].points, inner), X, Y, false)}V${Y(0)}H${X(visible[0].points[0][0])}Z`, fill: "var(--down)", "fill-opacity": .25, "clip-path": `url(#${id})` }));
    }
    for (const d of visible) if (d.points.length) svg.append(s("path", { class: "ln", d: path(thin(d.points, inner), X, Y, d.step), style: `stroke:${d.color}`, "stroke-dasharray": d.dash && "5 4" }));

    if (ends) {
      const tips = visible.filter((d) => d.points.length).map((d) => ({ d, p: d.points.at(-1) })).map((t) => ({ ...t, y: Y(t.p[1]) + 4 })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < tips.length; i++) tips[i].y = Math.max(tips[i].y, tips[i - 1].y + 15);
      const spill = tips.length ? Math.max(0, tips.at(-1).y - (height - pad.bottom)) : 0;
      for (const { d, p, y } of tips) svg.append(
        s("circle", { cx: X(p[0]), cy: Y(p[1]), r: 4, style: `fill:${d.color};stroke:var(--card);stroke-width:2` }),
        s("text", { class: "end", x: X(p[0]) + 9, y: y - spill }, read(d, p[1])));
    }
    const markLine = s("line", { class: "cross", y1: pad.top, y2: height - pad.bottom, style: "stroke:var(--up);stroke-width:2", visibility: "hidden" });
    redrawMark = () => { if (marker == null || marker < from || marker > to) markLine.setAttribute("visibility", "hidden"); else { markLine.setAttribute("x1", X(marker)); markLine.setAttribute("x2", X(marker)); markLine.setAttribute("visibility", "visible"); } };
    redrawMark();
    const cross = s("line", { class: "cross", y1: pad.top, y2: height - pad.bottom, visibility: "hidden" });
    const dots = visible.map((d) => s("circle", { r: 4.5, visibility: "hidden", style: `fill:${d.color};stroke:var(--card);stroke-width:2` }));
    svg.append(markLine, cross, ...dots);

    const times = [...new Set(visible.flatMap((d) => d.points.map((p) => p[0])))].sort((a, b) => a - b);
    let index = times.length - 1;
    const hide = () => { hideTip(); [cross, ...dots].forEach((n) => n.setAttribute("visibility", "hidden")); };
    const show = (event, time) => {
      cross.setAttribute("x1", X(time)); cross.setAttribute("x2", X(time)); cross.setAttribute("visibility", "visible");
      const rows = [];
      visible.forEach((d, i) => {
        const at = lastAtOrBefore(d.points.map((p) => p[0]), time), point = d.points[at];
        const ended = at === d.points.length - 1 && point && time - point[0] > 62 * DAY;
        dots[i].setAttribute("visibility", point && !ended ? "visible" : "hidden");
        if (!point || ended) return;
        dots[i].setAttribute("cx", X(time)); dots[i].setAttribute("cy", Y(point[1]));
        rows.push([point[1], d.name, d.color, read(d, point[1])]);
      });
      rows.sort((a, b) => b[0] - a[0]);
      showTip(event, fmtDate(time), rows.map(([, n, c, text]) => [unit === "%" ? text : `${text} ${unit}`, n, c]));
    };
    const timeAt = (event) => {
      const box = svg.getBoundingClientRect(), t = from + ((event.clientX - box.left - pad.left) / inner) * (to - from);
      const i = Math.max(0, lastAtOrBefore(times, t));
      index = i + 1 < times.length && times[i + 1] - t < t - times[i] ? i + 1 : i;
      // Between two decisions a step series is still defined, so follow the pointer's own date.
      return visible.every((d) => d.step) ? Math.round(Math.min(to, Math.max(from, t)) / DAY) * DAY : times[index];
    };
    svg.addEventListener("pointermove", (e) => show(e, timeAt(e)));
    svg.addEventListener("pointerleave", hide);
    svg.addEventListener("blur", hide);
    if (onpick) { svg.style.cursor = "pointer"; svg.addEventListener("click", (e) => onpick(timeAt(e))); }
    svg.addEventListener("keydown", (e) => {
      const move = { ArrowLeft: -1, ArrowRight: 1, PageUp: -20, PageDown: 20 }[e.key];
      if (!move) { if (e.key === "Enter" && onpick) onpick(times[index]); return; }
      e.preventDefault(); index = Math.max(0, Math.min(times.length - 1, index + move));
      const box = svg.getBoundingClientRect();
      show({ clientX: box.left + X(times[index]), clientY: box.top + 20 }, times[index]);
    });
    root.replaceChildren(svg);
  }
  root.setMark = (time) => { marker = time; redrawMark(); };
  watch(root, draw);
  return root;
}

const minmax = (list) => list.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
function path(points, X, Y, step) {
  let out = "", previous;
  for (const [t, v] of points) {
    const x = X(t).toFixed(1), y = Y(v).toFixed(1);
    out += previous == null ? `M${x},${y}` : step ? `H${x}V${y}` : `L${x},${y}`;
    previous = v;
  }
  return out;
}

/** Redraw on width changes, and stop once the element leaves the page. */
export function watch(node, draw) {
  let last = 0;
  const observer = new ResizeObserver(() => {
    if (!node.isConnected) { observer.disconnect(); return; }
    if (node.clientWidth !== last) { last = node.clientWidth; draw(); }
  });
  observer.observe(node);
}

export function spark(values, stance) {
  const clean = values.map((v, i) => [i, v]).filter((p) => p[1] != null);
  const [low, high] = minmax(clean.map((p) => p[1])), span = high - low || 1;
  const X = (i) => 2 + (i / (values.length - 1)) * 112, Y = (v) => 29 - ((v - low) / span) * 24;
  const color = { hiking: "var(--up)", cutting: "var(--down)" }[stance] || "var(--flat)", end = clean.at(-1);
  return s("svg", { viewBox: "0 0 120 34", preserveAspectRatio: "none", "aria-hidden": "true" },
    s("path", { d: path(clean, X, Y, true), fill: "none", style: `stroke:${color}`, "stroke-width": 1.75, "vector-effect": "non-scaling-stroke" }),
    s("path", { d: `M${X(end[0])},${Y(end[1])}h.01`, style: `stroke:${color}`, "stroke-width": 6, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }));
}
