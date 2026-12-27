import { borrowing } from "./borrowing.js";
import { compare } from "./compare.js";
import { curves } from "./curves.js";
import { economy } from "./economy.js";
import { sources } from "./sources.js";
import { world } from "./world.js";
import { h, hideTip } from "./util.js";

const VIEWS = { world: [world, "Overview"], compare: [compare, "Compare"], curves: [curves, "Yield curves"], borrowing: [borrowing, "Borrowing"], data: [sources, "Data"] };
const main = document.querySelector("main"), tabs = document.querySelector(".tabs");
let turn = 0;

async function route(first) {
  const [name, query = ""] = decodeURIComponent(location.hash.slice(1)).split("?");
  if (name === "main") return;
  const area = name.match(/^economy-([A-Z]{2})$/)?.[1], key = area ? "world" : VIEWS[name] ? name : "world", mine = ++turn;
  hideTip();
  for (const link of tabs.children) if (link.hash === `#${key}`) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  // Draw into a detached page so a slow view cannot overwrite a newer one.
  const page = h("div", { class: "page" });
  main.setAttribute("aria-busy", "true");
  try {
    await (area ? economy(page, new URLSearchParams(query), area) : VIEWS[key][0](page, new URLSearchParams(query)));
    if (mine !== turn) return;
    main.replaceChildren(page);
    tabs.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
    document.title = `${area ? page.querySelector("h1")?.textContent ?? "Not found" : VIEWS[key][1]} | DataRabbit`;
  } catch (error) {
    if (mine !== turn) return;
    console.error(error);
    main.replaceChildren(h("div", { class: "loading" }, h("p", {}, "The data did not load. Check your connection and try again."), h("button", { class: "btn", type: "button", style: "margin-top:12px", onclick: () => route() }, "Try again")));
  }
  main.removeAttribute("aria-busy");
  if (!first) scrollTo(0, 0);
}
addEventListener("hashchange", () => route());
route(true);
