import { economyHref, load, overview } from "./data.js";
import { spark, watch, niceTicks } from "./chart.js";
import { ARROWS, STANCES, fmtDate, h, hideTip, num, pct, pp, rate, s, seg, showTip, tone } from "./util.js";
import { star, watched } from "./watchlist.js";

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const word = (n) => WORDS[n] || String(n);

export async function world(root) {
  const [data, shapes] = await Promise.all([overview(), load("assets/world.json")]);
  const majors = tiles(data);
  root.replaceChildren(hero(data), majors.root, map(data, shapes), breadth(data), table(data, majors.draw));
}

function hero({ economies, summary, as_of }) {
  const up = summary.hiking >= summary.cutting, total = economies.length;
  const lead = up ? summary.hiking : summary.cutting, other = up ? summary.cutting : summary.hiking;
  return h("section", { class: "hero" },
    h("div", { class: "hero-text" },
      h("h1", {}, `${lead} of ${total} central banks are `, h("em", { class: up ? "" : "d" }, up ? "raising" : "cutting"), " rates"),
      h("p", {}, `${word(other)} ${other === 1 ? "is" : "are"} ${up ? "cutting" : "raising"} and ${word(summary.hold).toLowerCase()} ${summary.hold === 1 ? "has" : "have"} not moved in six months. Official policy rates to ${fmtDate(as_of)}. `, h("a", { href: "brief/index.html" }, "Read the weekly brief"))),
    h("figure", { class: "card" },
      h("div", { class: "head" }, h("div", {}, h("h2", {}, "Policy rate change over 12 months"), h("p", {}, "Percentage points. Select a bar to open the economy.")),
        h("div", { class: "legend" }, ["up:Higher", "down:Lower"].map((k) => h("span", { class: "key", style: `--c:var(--${k.split(":")[0]})` }, h("i", { class: "box" }), k.split(":")[1])))),
      hop(economies)));
}

function hop(economies) {
  const list = economies.filter((e) => e.change12m != null).sort((a, b) => b.change12m - a.change12m || a.name.localeCompare(b.name));
  const root = h("div", { class: "hop" });
  watch(root, () => {
    const W = Math.max(860, root.clientWidth), H = 270, left = 34, slot = (W - left) / list.length, bar = Math.min(24, slot - 4);
    const ticks = niceTicks(Math.min(0, ...list.map((e) => e.change12m)), Math.max(0, ...list.map((e) => e.change12m)), 7);
    const Y = (v) => 14 + (1 - (v - ticks[0]) / (ticks.at(-1) - ticks[0])) * (H - 28);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "group", "aria-label": "Policy rate change over 12 months by central bank" });
    for (const t of ticks) svg.append(s("line", { x1: left, x2: W, y1: Y(t), y2: Y(t), style: `stroke:var(--${t ? "line" : "line-2"})` }), s("text", { x: left - 8, y: Y(t) + 4, "text-anchor": "end" }, pp(t).replace(".00", "")));
    list.forEach((e, i) => {
      const x = left + slot * i + (slot - bar) / 2, v = e.change12m, zero = Y(0), end = Y(v), size = Math.abs(end - zero), r = Math.min(4, size);
      const shape = v > 0 ? `M${x},${zero}V${end + r}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}V${zero}Z` : `M${x},${zero}V${end - r}q0,${r} ${r},${r}h${bar - 2 * r}q${r},0 ${r},${-r}V${zero}Z`;
      const tip = (event) => showTip(event, e.name, [[pp(v), "points over 12 months"], [rate(e.rate), "policy rate now"]]);
      svg.append(s("a", { href: economyHref(e.id), "aria-label": `${e.name}: ${pp(v)} points, now ${rate(e.rate)}`, onpointermove: tip, onpointerleave: hideTip, onfocus: tip, onblur: hideTip },
        s("rect", { x: left + slot * i, y: 0, width: slot, height: H, fill: "transparent" }),
        Math.abs(v) < 0.005 ? s("rect", { x, y: zero - 1.5, width: bar, height: 3, rx: 1.5, style: "fill:var(--flat)" })
          : s("path", { d: shape, style: `fill:var(--${v > 0 ? "up" : "down"})` }),
        s("text", { x: x + bar / 2, y: v < -0.004 ? zero - 7 : zero + 16, "text-anchor": "middle", style: "font-size:11px" }, e.id === "XM" ? "EA" : e.id)));
    });
    root.replaceChildren(svg);
  });
  return root;
}

function tiles({ economies }) {
  const root = h("section", { class: "tiles" });
  const draw = () => {
    const mine = watched().filter((id) => economies.some((e) => e.id === id));
    const pick = (mine.length ? mine : ["US", "XM", "GB", "JP", "IN", "CN"]).map((id) => economies.find((e) => e.id === id)).filter(Boolean);
    root.setAttribute("aria-label", mine.length ? "Policy rates you watch" : "Major policy rates");
    root.replaceChildren(...pick.map((e) => h("a", { class: "tile", href: economyHref(e.id) },
    h("span", {}, e.name), h("b", {}, rate(e.rate)),
    h("span", {}, e.move ? `${ARROWS[e.move.to > e.move.from ? "hiking" : "cutting"]} ${num(Math.abs(e.move.to - e.move.from))} on ${fmtDate(e.move.date)}` : "No change on record"),
    spark(e.spark, e.stance))));
  };
  draw();
  return { root, draw };
}

const LENSES = {
  rate: { text: "Rate", ramp: "q", get: (e) => e.rate, show: rate, cuts: [1, 2, 3, 4, 6, 10], labels: ["<1%", "1–2", "2–3", "3–4", "4–6", "6–10", "10+"] },
  change: { text: "12-month change", ramp: "d", get: (e) => e.change12m, show: (v) => `${pp(v)} pts`, cuts: [-1, -0.5, -0.005, 0.005, 0.5, 1], labels: ["−1 or more", "to −0.5", "Lower", "Same", "Higher", "+0.5 to", "+1 or more"] },
  real: { text: "After inflation", ramp: "d", get: (e) => e.real, show: pct, cuts: [-2, -1, -0.25, 0.25, 1, 2], labels: ["<−2%", "−2 to −1", "Below 0", "Near 0", "Above 0", "1 to 2", "2+"] },
};

function map({ economies, numeric, euro, feed, names }, shapes) {
  const byId = Object.fromEntries(economies.map((e) => [e.id, e]));
  const economyOf = (id) => byId[id] || (euro.includes(id) ? byId.XM : null);
  const holder = h("div", { class: "map" });
  const draw = (key) => {
    const lens = LENSES[key];
    const color = (value) => { const bin = lens.cuts.findIndex((cut) => value < cut); return `var(--${lens.ramp}${(bin < 0 ? 6 : bin) + 1})`; };
    const props = (id) => {
      const e = id && economyOf(id), value = e && lens.get(e);
      if (!e || value == null) return { style: "fill:var(--nodata)" };
      const name = names[id], tip = (event) => showTip(event, e.id === id ? name : `${name} (euro area)`, [[lens.show(value), { rate: "policy rate", change: "over 12 months", real: "policy rate minus inflation" }[key]], [STANCES[e.stance], e.move ? `last moved ${fmtDate(e.move.date)}` : ""]]);
      return { class: "live", style: `fill:${color(value)}`, tabindex: -1, role: "link", "aria-label": `${name} ${lens.show(value)}`, onclick: () => { hideTip(); location.hash = `economy-${id}`; }, onpointermove: tip, onpointerleave: hideTip };
    };
    holder.replaceChildren(
      s("svg", { viewBox: `0 0 ${shapes.width} ${shapes.height}`, role: "img", "aria-label": `World map of ${lens.text.toLowerCase()}. The table below lists every value.` },
        shapes.shapes.map((shape) => s("path", { d: shape.d, ...props(numeric[shape.n]) })),
        Object.entries(shapes.points).filter(([id]) => economyOf(id)).map(([id, [cx, cy]]) => s("circle", { cx, cy, r: 4, ...props(id) }))),
      h("div", { class: "bins", "aria-hidden": "true" }, lens.labels.map((label, i) => h("div", {}, h("i", { style: `background:var(--${lens.ramp}${i + 1})` }), label))));
  };
  draw("rate");
  return h("section", { class: "card world" },
    h("div", {}, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Rates around the world"), h("p", {}, "Euro members share the ECB rate. Grey areas have no current series.")),
      seg("Map measure", Object.entries(LENSES).map(([k, v]) => [k, v.text]), "rate", draw)), holder),
    h("div", {}, h("div", { class: "head", style: "margin-bottom:8px" }, h("h2", {}, "Latest moves")),
      h("ul", { class: "feed", tabindex: 0, "aria-label": "Latest policy rate moves" }, feed.slice(0, 40).map((m) => {
        const way = m.to > m.from ? "hiking" : "cutting";
        return h("li", {}, h("a", { href: economyHref(m.id) }, h("span", { class: `arrow ${way}`, "aria-label": way === "hiking" ? "Raised" : "Cut" }, ARROWS[way]),
          h("b", {}, names[m.id]), h("span", {}, rate(m.to)), h("span", { class: "fine" }, `${pp(m.to - m.from)} from ${rate(m.from)}, ${fmtDate(m.date)}`)));
      }))));
}

function breadth({ breadth: rows, as_of }) {
  const root = h("div", { class: "chart" });
  watch(root, () => {
    const W = root.clientWidth, H = 300, left = 46, right = 8, inner = W - left - right, slot = inner / rows.length;
    const Y = (share) => 12 + (1 - (share + 100) / 200) * (H - 40), share = (n, r) => (r.total ? (100 * n) / r.total : 0);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", tabindex: 0, "aria-label": "Share of central banks with higher or lower policy rates than three months earlier, monthly since 2000" });
    for (const t of [-100, -50, 0, 50, 100]) svg.append(s("line", { class: t ? "grid" : "zero", x1: left, x2: W - right, y1: Y(t), y2: Y(t) }), s("text", { x: left - 8, y: Y(t) + 4, "text-anchor": "end" }, `${Math.abs(t)}%`));
    const bars = (key, color, sign) => s("path", { style: `fill:var(--${color})`, d: rows.map((r, i) => { const top = Y(sign * share(r[key], r)); return r[key] ? `M${(left + i * slot).toFixed(1)},${Y(0)}V${top.toFixed(1)}h${Math.max(1, slot - .6).toFixed(1)}V${Y(0)}Z` : ""; }).join("") });
    svg.append(bars("up", "up", 1), bars("down", "down", -1));
    const every = W < 640 ? 10 : 2;
    rows.forEach((r, i) => { const [y, m] = r.month.split("-"); if (m === "01" && y % every === 0) svg.append(s("text", { x: left + i * slot, y: H - 6, "text-anchor": i ? "middle" : "start" }, y)); });
    const cursor = s("rect", { y: 12, width: Math.max(2, slot), height: H - 40, style: "fill:var(--ink);opacity:.14", visibility: "hidden" });
    svg.append(cursor);
    let at = rows.length - 1;
    const show = (event) => { const r = rows[at]; cursor.setAttribute("x", left + at * slot); cursor.setAttribute("visibility", "visible"); showTip(event, fmtDate(r.month), [[`${r.up} of ${r.total}`, "higher than 3 months before", "var(--up)"], [`${r.down} of ${r.total}`, "lower", "var(--down)"]]); };
    const hide = () => { cursor.setAttribute("visibility", "hidden"); hideTip(); };
    svg.addEventListener("pointermove", (e) => { at = Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientX - svg.getBoundingClientRect().left - left) / slot))); show(e); });
    svg.addEventListener("pointerleave", hide); svg.addEventListener("blur", hide);
    svg.addEventListener("keydown", (e) => { const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!move) return; e.preventDefault(); at = Math.max(0, Math.min(rows.length - 1, at + move)); const box = svg.getBoundingClientRect(); show({ clientX: box.left + left + at * slot, clientY: box.top + 30 }); });
    root.replaceChildren(svg);
  });
  return h("section", { class: "card" }, h("div", { class: "head" },
    h("div", {}, h("h2", {}, "How synchronised is the cycle?"), h("p", {}, `Share of central banks whose rate is higher or lower than three months earlier. The last bar runs to ${fmtDate(as_of)}.`)),
    h("div", { class: "legend" }, h("span", { class: "key", style: "--c:var(--up)" }, h("i", { class: "box" }), "Higher"), h("span", { class: "key", style: "--c:var(--down)" }, h("i", { class: "box" }), "Lower"))), root);
}

const COLUMNS = [
  ["name", "Economy", (e) => e.name], ["stance", "Direction", (e) => ["cutting", "hold", "hiking"].indexOf(e.stance)], ["rate", "Rate", (e) => e.rate],
  ["change", "12-month change", (e) => e.change12m], ["inflation", "Inflation", (e) => e.inflation], ["real", "After inflation", (e) => e.real],
  ["rank", "20-year rank", (e) => e.rank20y], ["moved", "Last move", (e) => e.move?.date], ["asof", "Data to", (e) => e.date],
];

function table({ economies }, onwatch) {
  let key = "rate", descending = true, query = "", only = false;
  const body = h("tbody"), head = h("tr");
  const draw = () => {
    const get = COLUMNS.find((c) => c[0] === key)[2];
    const mine = watched(), rows = economies.filter((e) => (!only || mine.includes(e.id)) && `${e.name} ${e.currency} ${e.bank}`.toLowerCase().includes(query)).sort((a, b) => {
      const x = get(a), y = get(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return (x < y ? -1 : x > y ? 1 : 0) * (descending ? -1 : 1);
    });
    head.replaceChildren(...COLUMNS.map(([id, text]) => h("th", { class: id === "stance" && "l", "aria-sort": id === key && (descending ? "descending" : "ascending") },
      h("button", { type: "button", onclick: () => { descending = id === key ? !descending : id !== "name"; key = id; draw(); } }, text, id === key ? (descending ? " ↓" : " ↑") : ""))), h("th", {}, "Five years"));
    body.replaceChildren(...rows.map((e) => h("tr", { class: "go", onclick: (event) => { if (!event.target.closest("a, button")) location.hash = `economy-${e.id}`; } },
      h("td", {}, star(e.id, e.name, { onchange: () => { onwatch(); if (only) draw(); } }), h("a", { href: economyHref(e.id) }, e.name), " ", h("span", { class: "fine" }, e.currency)),
      h("td", { class: "l" }, h("span", { class: "pill" }, h("span", { class: `arrow ${e.stance}`, "aria-hidden": "true" }, ARROWS[e.stance]), STANCES[e.stance])),
      h("td", {}, h("b", {}, rate(e.rate))), h("td", { class: tone(e.change12m) }, pp(e.change12m)),
      h("td", { title: e.inflation_month && fmtDate(e.inflation_month) }, pct(e.inflation)), h("td", {}, pct(e.real)),
      h("td", {}, `${e.rank20y}%`), h("td", {}, e.move ? fmtDate(e.move.date) : "n/a"), h("td", { class: "muted" }, fmtDate(e.date)), h("td", {}, spark(e.spark, e.stance)))));
    if (!rows.length) body.append(h("tr", {}, h("td", { colspan: 10 }, only && !mine.length ? "You are not watching any economy yet. Turn this filter off and select a star to add one." : "No economy matches that search.")));
  };
  draw();
  return h("section", { class: "card" }, h("div", { class: "head" },
    h("div", {}, h("h2", {}, "Every central bank"), h("p", {}, "Star an economy to pin it to the top of this page. 20-year rank is the share of month-ends when the rate was at or below today's.")),
    h("div", { class: "controls" }, h("button", { class: "btn", type: "button", "aria-pressed": "false", onclick: (e) => { only = !only; e.currentTarget.setAttribute("aria-pressed", String(only)); draw(); } }, "★ Watching"), h("input", { class: "field", id: "economy-search", type: "search", placeholder: "Find an economy", "aria-label": "Find an economy", oninput: (e) => { query = e.target.value.trim().toLowerCase(); draw(); } }),
      h("a", { class: "btn", href: "data/v1/latest.json" }, "Open as JSON"))),
    h("div", { class: "scroll" }, h("table", {}, h("thead", {}, head), body)));
}
