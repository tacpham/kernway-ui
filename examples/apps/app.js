// The reference apps: every screen is drawn from its schema (apps.json lists them). This file only
// wires the parts every app has once: the data client, the named functions, the person's role and a
// menu. No screen has code of its own (roadmap U1).
import { uiAutoload, uiLoad } from "kernway-ui/loader";
import { UiDataClient, UiRestAdapter } from "kernway-ui";
import { loadLocale, onLocaleChange, t } from "kernway-ui/dom";
import { functions } from "./functions.js";

uiAutoload();
await Promise.all(["ui-context", "ui-page", "ui-record", "ui-resource-screen", "ui-locale-switch"].map((tag) => uiLoad(tag)));
// A second language the app adds (the framework ships English): its texts and the schemas' are keys.
await loadLocale("fr", "locales/fr.json");

const apps = await (await fetch("apps.json")).json();
const ctx = document.querySelector("ui-context");
const main = document.querySelector(".app-main");
const nav = document.querySelector(".app-nav");
const role = document.querySelector(".app-role select");
let roles = [];

// The role goes to the server too: it keeps what a role may not change.
ctx.data = new UiDataClient(new UiRestAdapter({ baseUrl: "/api", headers: () => (roles.length ? { "x-ui-roles": roles.join(",") } : {}) }));
ctx.registry = functions;
role.addEventListener("change", () => {
  roles = role.value ? [role.value] : [];
  ctx.roles = roles;
});

for (const app of apps) {
  const a = document.createElement("a");
  a.href = `#/${app.name}`;
  a.dataset["text"] = app.title;
  nav.append(a);
}
// The page's own texts follow the language too (the screens write theirs again by themselves).
const texts = () => {
  const lang = document.documentElement.lang || "en";
  for (const el of document.querySelectorAll("[data-text]")) el.firstChild ? (el.firstChild.textContent = t(lang, el.dataset["text"])) : (el.textContent = t(lang, el.dataset["text"]));
};
onLocaleChange(texts);
texts();

const screens = new Map();
async function screenOf(app) {
  if (screens.has(app.name)) return screens.get(app.name);
  // A screen written by hand (`screen` in apps.json): its module draws it.
  if (app.screen) {
    const el = document.createElement("section");
    el.className = "app-screen";
    screens.set(app.name, el);
    main.append(el);
    await (await import(`./${app.screen}`)).default(el, { data: ctx.data });
    return el;
  }
  const schema = await (await fetch(app.schema)).json();
  // One record (`record` in apps.json), its own addresses (a detail route), or a list with its records beside it.
  const tag = app.record !== undefined ? "ui-record" : schema["x-ui-table"]?.detailRoute ? "ui-resource-screen" : "ui-page";
  const el = document.createElement(tag);
  el.schema = schema;
  if (app.record !== undefined) el.recordId = app.record;
  screens.set(app.name, el);
  main.append(el);
  return el;
}

async function show() {
  const name = location.hash.slice(2).split("/")[0];
  const app = apps.find((a) => a.name === name);
  if (!app) return history.replaceState(null, "", `#/${apps[0].name}`), show();
  const el = await screenOf(app);
  for (const [key, s] of screens) s.hidden = key !== app.name;
  for (const a of nav.children) a.toggleAttribute("aria-current", a.getAttribute("href") === `#/${app.name}`);
  document.title = `${app.title} · kernway-ui reference apps`;
  return el;
}
addEventListener("hashchange", () => void show());
await show();
