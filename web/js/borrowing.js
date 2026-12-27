import { compareHref, getLine, load, overview } from "./data.js";
import { lineChart, niceTicks, watch } from "./chart.js";
import { fmtDate, h, hideTip, num, pct, pp, s, seg, showTip, toTime } from "./util.js";

const KINDS = {
  mortgage: ["Mortgages", "Interest rate on new home loans, all maturities."],
  deposit: ["Savings", "Interest rate on new household deposits with an agreed maturity."],
  business: ["Business loans", "Interest rate on new loans to companies, excluding overdrafts."],
  gov10y: ["Government, 10-year", "Long-term government bond yield, monthly average. Includes EU members outside the euro."],
};

export async function borrowing(root) {
  const [lines, { names }] = await Promise.all([load("app/lines.json"), overview()]);
  let kind = "mortgage", chosen = "DE";
  const intro = h("p"), rank = h("div", { class: "chart" }), history = h("div"), title = h("h2"), latestNote = h("p"), margin = h("div");
  const rowsFor = (k) => {
    const all = Object.entries(lines).filter(([id]) => id.startsWith(`${k}/`)).map(([id, [dates, values]]) => ({ id: id.split("/")[1], dates, values }));
    const newest = all.map((r) => r.dates.at(-1)).sort().at(-1);
    return all.filter((r) => toTime(newest) - toTime(r.dates.at(-1)) < 100 * 864e5).map((r) => {
      const [y, m] = r.dates.at(-1).split("-"), before = r.dates.indexOf(`${y - 1}-${m}`);
      return { id: r.id, name: names[r.id], date: r.dates.at(-1), now: r.values.at(-1), then: before < 0 ? null : r.values[before] };
    }).sort((a, b) => b.now - a.now);
  };

  function drawRank() {
    const rows = rowsFor(kind);
    if (!rows.some((r) => r.id === chosen)) chosen = rows[0].id;
    intro.textContent = KINDS[kind][1];
    const span = rows.filter((r) => r.id !== "XM");
    latestNote.textContent = `${span[0].name} pays the most, ${pct(span[0].now)}. ${span.at(-1).name} pays the least, ${pct(span.at(-1).now)}. Data to ${fmtDate(rows.map((r) => r.date).sort().at(-1))}.`;
    if (kind === "deposit") latestNote.textContent = `Savers in ${span[0].name} earn the most, ${pct(span[0].now)}. Savers in ${span.at(-1).name} earn the least, ${pct(span.at(-1).now)}. Data to ${fmtDate(rows.map((r) => r.date).sort().at(-1))}.`;
    const draw = () => {
      const W = rank.clientWidth; if (!W) return;
      const line = 27, left = 118, right = 56, H = rows.length * line + 30, values = rows.flatMap((r) => [r.now, r.then]).filter((v) => v != null);
      const ticks = niceTicks(Math.min(...values), Math.max(...values), 4), X = (v) => left + ((v - ticks[0]) / (ticks.at(-1) - ticks[0])) * (W - left - right);
      const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "group", "aria-label": `${KINDS[kind][0]} by country, now and a year earlier` });
      for (const t of ticks) svg.append(s("line", { class: "grid", x1: X(t), x2: X(t), y1: 0, y2: H - 26 }), s("text", { x: X(t), y: H - 8, "text-anchor": "middle" }, `${num(t, t % 1 ? 1 : 0)}%`));
      rows.forEach((r, i) => {
        const y = i * line + line / 2, pick = () => { chosen = r.id; hideTip(); draw(); drawHistory(); rank.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true }); };
        const tip = (e) => showTip(e, r.name, [[pct(r.now), fmtDate(r.date), "var(--s1)"], [pct(r.then), "a year earlier", "var(--flat)"]]);
        svg.append(s("g", { role: "button", tabindex: 0, "aria-pressed": String(r.id === chosen), "aria-label": `${r.name}: ${pct(r.now)}`, style: "cursor:pointer", onclick: pick, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } }, onpointermove: tip, onpointerleave: hideTip, onblur: hideTip },
          s("rect", { x: 0, y: y - line / 2, width: W, height: line, rx: 6, style: `fill:${r.id === chosen ? "var(--sunk)" : "transparent"}` }),
          s("text", { x: 8, y: y + 4, style: `fill:var(--ink);font-weight:${r.id === "XM" || r.id === chosen ? 700 : 500};font-size:13px` }, r.name),
          r.then != null && s("line", { x1: X(r.then), x2: X(r.now), y1: y, y2: y, style: "stroke:var(--line-2);stroke-width:2" }),
          r.then != null && s("circle", { cx: X(r.then), cy: y, r: 4, style: "fill:var(--card);stroke:var(--flat);stroke-width:2" }),
          s("circle", { cx: X(r.now), cy: y, r: 5, style: "fill:var(--s1)" }),
          s("text", { x: W - 4, y: y + 4, "text-anchor": "end", style: "fill:var(--ink);font-weight:600" }, pct(r.now))));
      });
      rank.replaceChildren(svg);
    };
    rank.redraw = draw; draw();
  }
  async function drawHistory() {
    const area = kind === "gov10y" ? "DE" : "XM";
    const wanted = [[`${kind}/${chosen}`, names[chosen], "var(--s2)"], ...(chosen === area || !lines[`${kind}/${area}`] ? [] : [[`${kind}/${area}`, names[area], "var(--s1)"]]), ["policy/XM", "ECB policy rate", "var(--flat)"]];
    const loaded = await Promise.all(wanted.map(([id]) => getLine(id)));
    title.textContent = `${names[chosen]} over time`;
    history.replaceChildren(h("div", { class: "legend", style: "margin-bottom:8px" }, wanted.map(([, n, c], i) => h("span", { class: "key", style: `--c:${c}` }, h("i", { class: i === wanted.length - 1 && "dash" }), n))),
      lineChart({ height: innerWidth > 980 ? Math.max(330, rowsFor(kind).length * 27 + 24) : 330, from: Math.max(loaded[0].x[0], Date.UTC(2003, 0, 1)), label: `${names[chosen]} history`, series: wanted.map(([, name, color], i) => ({ name, color, dash: i === wanted.length - 1, ...loaded[i] })) }),
      h("p", { style: "margin-top:12px" }, h("a", { href: compareHref(wanted.map((w) => w[0]), "ALL") }, "Open in Compare")));
  }
  function drawMargin() {
    const loans = Object.fromEntries(rowsFor("mortgage").map((r) => [r.id, r])), rows = rowsFor("deposit").filter((r) => loans[r.id]).map((r) => ({ ...r, loan: loans[r.id].now, gap: loans[r.id].now - r.now })).sort((a, b) => b.gap - a.gap);
    const most = Math.max(...rows.map((r) => r.gap));
    margin.replaceChildren(h("ul", { class: "gaps" }, rows.map((r) => h("li", { class: r.id === "XM" && "all" }, h("span", {}, r.name), h("i", { style: `--w:${(100 * Math.max(0, r.gap)) / most}%` }), h("b", {}, pp(r.gap)), h("span", { class: "fine" }, `${pct(r.loan)} less ${pct(r.now)}`)))));
  }
  root.replaceChildren(
    h("header", { class: "page-head" }, h("div", {}, h("h1", {}, "What Europe pays to borrow"), intro), seg("Rate type", Object.entries(KINDS).map(([k, v]) => [k, v[0]]), kind, (v) => { kind = v; drawRank(); drawHistory(); })),
    h("div", { class: "halves" },
      h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "By country"), latestNote), h("div", { class: "legend" }, h("span", { class: "key", style: "--c:var(--s1)" }, h("i", { class: "box", style: "border-radius:50%" }), "Latest"), h("span", { class: "key", style: "--c:var(--flat)" }, h("i", { class: "box", style: "border-radius:50%;background:none;border:2px solid var(--c)" }), "A year earlier"))), rank),
      h("section", { class: "card" }, h("div", { class: "head" }, title), history)),
    h("section", { class: "card" }, h("div", { class: "head" }, h("div", {}, h("h2", {}, "Mortgage rate minus savings rate"), h("p", {}, "Percentage points, new business only. A wide gap means savers see less of what borrowers pay."))), margin));
  watch(rank, () => rank.redraw?.()); drawRank(); drawHistory(); drawMargin();
}
