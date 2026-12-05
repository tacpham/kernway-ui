/**
 * The texts a schema shows (DOM-free), each with its place: field and group titles and descriptions,
 * option labels, tab, tab group and step titles, column titles, quick filters' "all", actions' and New buttons'
 * labels, `referenceLabel`. The framework writes each through `t()`, so an app may put its own text
 * keys there and translate them with `addMessages`; `kernway-ui i18n-check` lists those a dictionary
 * lacks.
 */
export interface UiSchemaText {
  /** JSON pointer of the text in the schema. */
  at: string;
  text: string;
}

const esc = (k: string): string => k.replace(/~/g, "~0").replace(/\//g, "~1");

/** Every text of `schema` the framework shows. */
export function schemaTexts(schema: unknown): UiSchemaText[] {
  const out: UiSchemaText[] = [];
  const add = (at: string, v: unknown): void => {
    if (typeof v === "string" && v.trim()) out.push({ at, text: v });
  };
  const list = (at: string, v: unknown, key: string): void => {
    if (Array.isArray(v)) v.forEach((x, i) => x && typeof x === "object" && add(`${at}/${i}/${key}`, (x as Record<string, unknown>)[key]));
  };
  const walk = (node: unknown, at: string): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach((x, i) => walk(x, `${at}/${i}`));
    const o = node as Record<string, unknown>;
    add(`${at}/title`, o["title"]);
    add(`${at}/description`, o["description"]);
    const opts = o["x-ui-options"] as Record<string, unknown> | undefined;
    if (opts && typeof opts === "object") {
      const labels = opts["labels"];
      if (labels && typeof labels === "object") for (const [k, v] of Object.entries(labels)) add(`${at}/x-ui-options/labels/${esc(k)}`, v);
      add(`${at}/x-ui-options/referenceLabel`, opts["referenceLabel"]);
    }
    list(`${at}/x-ui-tabs`, o["x-ui-tabs"], "title");
    // Titled groups of a tab, and the groups inside them.
    const groups = (where: string, v: unknown): void => {
      if (!Array.isArray(v)) return;
      v.forEach((g, i) => {
        if (!g || typeof g !== "object") return;
        add(`${where}/${i}/title`, (g as Record<string, unknown>)["title"]);
        groups(`${where}/${i}/groups`, (g as Record<string, unknown>)["groups"]);
      });
    };
    if (Array.isArray(o["x-ui-tabs"])) o["x-ui-tabs"].forEach((tab, i) => tab && typeof tab === "object" && groups(`${at}/x-ui-tabs/${i}/groups`, (tab as Record<string, unknown>)["groups"]));
    list(`${at}/x-ui-steps`, o["x-ui-steps"], "title");
    const table = o["x-ui-table"] as Record<string, unknown> | undefined;
    if (table && typeof table === "object") {
      list(`${at}/x-ui-table/columns`, table["columns"], "title");
      list(`${at}/x-ui-table/quickFilters`, table["quickFilters"], "all");
      list(`${at}/x-ui-table/rowActions`, table["rowActions"], "label");
      list(`${at}/x-ui-table/actions`, table["actions"], "label");
      list(`${at}/x-ui-table/bulkActions`, table["bulkActions"], "label");
    }
    const page = o["x-ui-page"] as Record<string, unknown> | undefined;
    if (page && typeof page === "object") {
      list(`${at}/x-ui-page/create`, page["create"], "label");
      list(`${at}/x-ui-page/recordActions`, page["recordActions"], "label");
    }
    for (const k of ["properties", "$defs", "definitions"]) {
      const sub = o[k];
      if (sub && typeof sub === "object") for (const [name, s] of Object.entries(sub)) walk(s, `${at}/${k}/${esc(name)}`);
    }
    for (const k of ["items", "additionalProperties"]) if (o[k] && typeof o[k] === "object") walk(o[k], `${at}/${k}`);
    for (const k of ["allOf", "anyOf", "oneOf"]) if (Array.isArray(o[k])) walk(o[k], `${at}/${k}`);
  };
  walk(schema, "");
  return out;
}

/** Whether `text` reads as a text key ("app.staff.name", "LOVE"): no spaces, letters first. */
export const looksLikeKey = (text: string): boolean => /^[A-Za-z][\w-]*(\.[\w-]+)*$/.test(text) && (text.includes(".") || /^[A-Z0-9_]+$/.test(text));
