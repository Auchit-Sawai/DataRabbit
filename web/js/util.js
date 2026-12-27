export const h = (tag, props = {}, ...children) => build(document.createElement(tag), props, children);
export const s = (tag, props = {}, ...children) => build(document.createElementNS("http://www.w3.org/2000/svg", tag), props, children);

function build(node, props, children) {
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "style") node.style.cssText = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat(3).filter((child) => child != null && child !== false));
  return node;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DAY = 864e5;

/** "2024-05-01" is that day; "2024-05" is a monthly value and sits on the month's last day. */
export function toTime(text) {
  const [year, month, day] = text.split("-").map(Number);
  return day ? Date.UTC(year, month - 1, day) : Date.UTC(year, month, 0);
}
export const isoDay = (time) => new Date(time).toISOString().slice(0, 10);
export function fmtDate(value) {
  const [year, month, day] = (typeof value === "number" ? isoDay(value) : value).split("-");
  return `${day ? `${+day} ` : ""}${MONTHS[+month - 1]} ${year}`;
}
export const num = (value, digits = 2) => (value == null || Number.isNaN(value) ? "n/a"
  : value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−"));
/** Policy rates are quoted to the precision the bank uses: 4.00, 2.35, 4.125. */
export const rate = (value) => (value == null ? "n/a" : `${num(value, Math.abs(value * 100 - Math.round(value * 100)) > 1e-6 ? 3 : 2)}%`);
export const pct = (value) => (value == null ? "n/a" : `${num(value)}%`);
export const pp = (value) => (value == null ? "n/a" : Math.abs(value) < 0.005 ? "0.00" : `${value > 0 ? "+" : ""}${num(value)}`);
export const tone = (value) => (value == null || Math.abs(value) < 0.005 ? "" : value > 0 ? "up" : "down");
export const ARROWS = { hiking: "▲", cutting: "▼", hold: "–" };
export const STANCES = { hiking: "Raising", cutting: "Cutting", hold: "On hold" };

/** Last index whose value is <= target in an ascending array, or -1. */
export function lastAtOrBefore(sorted, target) {
  let low = 0, high = sorted.length;
  while (low < high) { const mid = (low + high) >> 1; if (sorted[mid] <= target) low = mid + 1; else high = mid; }
  return low - 1;
}

export function seg(label, options, current, onpick) {
  const root = h("div", { class: "seg", role: "group", "aria-label": label });
  const draw = (selected) => root.replaceChildren(...options.map(([value, text]) =>
    h("button", { type: "button", "aria-pressed": String(value === selected), onclick: () => { draw(value); root.querySelector('[aria-pressed="true"]').focus(); onpick(value); } }, text)));
  draw(current);
  return root;
}

let tipNode;
export function showTip(event, title, rows) {
  tipNode ??= document.body.appendChild(h("div", { class: "tip", role: "status", hidden: true }));
  tipNode.replaceChildren(h("strong", {}, title), ...rows.map(([value, label, color]) =>
    h("div", {}, color && h("i", { style: `background:${color}` }), h("b", {}, value), h("span", { class: "muted" }, label))));
  tipNode.hidden = false;
  const box = tipNode.getBoundingClientRect();
  let { clientX: x, clientY: y } = event;
  if (x == null) { const target = event.target.getBoundingClientRect(); x = target.x + target.width / 2; y = target.y; }
  tipNode.style.left = `${Math.max(8, x + 16 + box.width > innerWidth ? x - box.width - 14 : x + 16)}px`;
  tipNode.style.top = `${Math.max(8, Math.min(y + 14, innerHeight - box.height - 8))}px`;
}
export const hideTip = () => { if (tipNode) tipNode.hidden = true; };

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
