import { h } from "./util.js";

/** The watchlist lives in this browser only. */
const KEY = "watchlist";
export function watched() {
  try { const list = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(list) ? list.filter((id) => /^[A-Z]{2}$/.test(id)) : []; } catch { return []; }
}
export function toggleWatched(id) {
  const list = watched(), next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: the star will not stick */ }
  return watched().includes(id);
}

/** A star button. `text` adds a visible label; onchange runs after each press. */
export function star(id, name, { text = false, onchange } = {}) {
  const button = h("button", { type: "button", class: text ? "btn star" : "star" });
  const draw = () => {
    const on = watched().includes(id);
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", `Watch ${name}`);
    button.replaceChildren(h("span", { "aria-hidden": "true" }, on ? "★" : "☆"), ...(text ? [on ? "Watching" : "Watch"] : []));
  };
  button.addEventListener("click", (event) => { event.stopPropagation(); toggleWatched(id); draw(); onchange?.(); });
  draw();
  return button;
}
