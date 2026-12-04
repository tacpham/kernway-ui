// ui-rich-text: shows the stored HTML cleaned; a paste from Word goes in cleaned; Bold from the
// toolbar; a link through the panel (a bad address refused); the toolbar is one tab stop.
import "../../src/components/rich-text/ui-rich-text.ts";
import "../../src/components/markdown/ui-markdown.ts";
import "../../src/components/code/ui-code.ts";
import "../../src/components/json/ui-json.ts";
import { UiDiff } from "../../src/components/diff/ui-diff.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export const richTextTests: [string, () => Promise<void>][] = [
  [
    "ui-rich-text: stored HTML cleaned; Word paste cleaned; Bold; link panel; toolbar roving",
    async () => {
      const form = new UiFormElement();
      form.schema = { type: "object", properties: { notes: { title: "Notes", type: "string", widget: "rich-text", maxLength: 15 } } } as UiSchema;
      form.value = { notes: '<p onclick="x()">Hello <b>there</b><script>bad()</script></p>' };
      document.getElementById("stage")!.append(form);
      try {
        await tick();
        const field = form.querySelector("ui-rich-text")!;
        const area = field.querySelector<HTMLElement>(".ui-rich-text__area")!;
        if (area.innerHTML !== "<p>Hello <strong>there</strong></p>") throw new Error(`shown: ${area.innerHTML}`);
        if (area.getAttribute("role") !== "textbox" || !area.getAttribute("aria-labelledby")) throw new Error("named textbox");
        if (field.querySelector(".ui-rich-text__count")!.textContent !== "11 / 15 characters") throw new Error(`count: ${field.querySelector(".ui-rich-text__count")!.textContent}`);
        // Toolbar: one tab stop, arrows move.
        const tools = [...field.querySelectorAll<HTMLElement>(".ui-rich-text__toolbar button, .ui-rich-text__toolbar select")];
        if (tools.filter((t) => t.tabIndex === 0).length !== 1) throw new Error("one tab stop");
        tools[1]!.tabIndex = 0;
        tools[0]!.tabIndex = -1;
        tools[1]!.focus();
        tools[1]!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        if (document.activeElement !== tools[2]) throw new Error("arrow right");
        // Paste from Word at the end.
        area.focus();
        const sel = getSelection()!;
        const r = document.createRange();
        r.selectNodeContents(area);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
        const data = new DataTransfer();
        data.setData("text/html", "<html><head><style>p{}</style></head><body><p class=MsoNormal><span style='color:red'>Back door</span><o:p></o:p></p></body></html>");
        data.setData("text/plain", "Back door");
        area.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
        const value = (): string => String((form.value as Record<string, unknown>)["notes"] ?? "");
        if (!value().includes("Back door") || /style|class|span|o:p/.test(value())) throw new Error(`paste: ${value()}`);
        // Bold over everything.
        r.selectNodeContents(area);
        sel.removeAllRanges();
        sel.addRange(r);
        field.querySelector<HTMLButtonElement>('[data-ui-tool="italic"]')!.click();
        if (!value().includes("<em>")) throw new Error(`italic: ${value()}`);
        // Link: a bad address is refused, a good one applied.
        r.selectNodeContents(area.querySelector("strong")!);
        sel.removeAllRanges();
        sel.addRange(r);
        area.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
        const url = field.querySelector<HTMLInputElement>(".ui-rich-text__panel input[type=url]")!;
        if (document.activeElement !== url) throw new Error("panel focus");
        url.value = "javascript:alert(1)";
        url.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        await tick();
        if (field.querySelector<HTMLElement>(".ui-rich-text__panel-error")!.hidden || url.getAttribute("aria-invalid") !== "true") throw new Error("bad url refused");
        url.value = "https://example.com/";
        url.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        await tick();
        if (!field.querySelector<HTMLElement>(".ui-rich-text__panel")!.hidden) throw new Error("panel closes");
        if (!/<a href="https:\/\/example.com\/" rel="noopener noreferrer">/.test(value())) throw new Error(`link: ${value()}`);
        if (field.querySelector(".ui-rich-text__count")!.hasAttribute("data-ui-over") !== true) throw new Error("over the limit");
      } finally {
        form.remove();
      }
    },
  ],
];

richTextTests.push([
  "ui-markdown: the preview follows the text; Bold wraps the selection; narrow shows tabs; read only shows the preview",
  async () => {
    const form = new UiFormElement();
    form.schema = { type: "object", properties: { readme: { title: "Read me", type: "string", widget: "markdown" } } } as UiSchema;
    form.value = { readme: "# Hi\n\n<b>raw</b>" };
    const stage = document.getElementById("stage")!;
    form.style.inlineSize = "1100px";
    stage.append(form);
    try {
      await tick();
      const field = form.querySelector<HTMLElement>("ui-markdown")!;
      const preview = field.querySelector<HTMLElement>(".ui-markdown__preview")!;
      if (preview.innerHTML !== "<h2>Hi</h2><p>&lt;b&gt;raw&lt;/b&gt;</p>") throw new Error(`preview: ${preview.innerHTML}`);
      if (getComputedStyle(field.querySelector(".ui-markdown__tabs")!).display !== "none" || getComputedStyle(preview).display === "none") throw new Error(`wide: side by side (${field.clientWidth}px)`);
      const area = field.querySelector<HTMLTextAreaElement>("textarea")!;
      area.focus();
      area.setSelectionRange(2, 4);
      field.querySelector<HTMLButtonElement>('[data-ui-tool="bold"]')!.click();
      if ((form.value as Record<string, unknown>)["readme"] !== "# **Hi**\n\n<b>raw</b>") throw new Error(`bold: ${JSON.stringify(form.value)}`);
      if (!preview.innerHTML.startsWith("<h2><strong>Hi</strong></h2>")) throw new Error(`preview after: ${preview.innerHTML}`);
      form.style.inlineSize = "320px";
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      if (getComputedStyle(field.querySelector(".ui-markdown__tabs")!).display === "none" || getComputedStyle(preview).display !== "none") throw new Error("narrow: tabs, write shown");
      field.querySelector<HTMLButtonElement>('[data-ui-tab="preview"]')!.click();
      if (getComputedStyle(preview).display === "none" || getComputedStyle(field.querySelector(".ui-markdown__write")!).display !== "none") throw new Error("preview tab");
    } finally {
      form.remove();
    }
  },
]);

richTextTests.push([
  "ui-code: coloured copy matches the text; line numbers; Tab indents lines, Shift+Tab outdents; Enter keeps the indent; Escape then Tab leaves",
  async () => {
    const form = new UiFormElement();
    form.schema = { type: "object", properties: { q: { title: "Query", type: "string", widget: "code", "x-ui-options": { language: "sql" } } } } as UiSchema;
    form.value = { q: "select a\nfrom t" };
    document.getElementById("stage")!.append(form);
    try {
      await tick();
      const field = form.querySelector<HTMLElement>("ui-code")!;
      const area = field.querySelector<HTMLTextAreaElement>("textarea")!;
      const view = field.querySelector<HTMLElement>(".ui-code__view")!;
      if (view.textContent !== "select a\nfrom t\n" || view.querySelectorAll(".ui-code__t--keyword").length !== 2) throw new Error(`view: ${view.innerHTML}`);
      if (field.querySelector(".ui-code__gutter")!.textContent !== "12") throw new Error("line numbers");
      if (area.getBoundingClientRect().height !== view.getBoundingClientRect().height) throw new Error(`same height: ${area.getBoundingClientRect().height} ${view.getBoundingClientRect().height}`);
      const value = (): unknown => (form.value as Record<string, unknown>)["q"];
      const key = (k: string, more: KeyboardEventInit = {}): boolean => area.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
      area.focus();
      area.setSelectionRange(0, area.value.length);
      key("Tab");
      if (value() !== "  select a\n  from t") throw new Error(`indent: ${JSON.stringify(value())}`);
      key("Tab", { shiftKey: true });
      if (value() !== "select a\nfrom t") throw new Error(`outdent: ${JSON.stringify(value())}`);
      area.value = "where (";
      area.setSelectionRange(7, 7);
      key("Enter");
      if (area.value !== "where (\n  ") throw new Error(`enter: ${JSON.stringify(area.value)}`);
      key("Escape");
      if (!key("Tab")) throw new Error("Escape then Tab is not taken");
      if (key("Tab")) throw new Error("Tab indents again after");
    } finally {
      form.remove();
    }
  },
]);

richTextTests.push([
  "ui-json: a tree of rows; editing, adding, removing, renaming; schema problems by place; text mode keeps the value while it is not JSON",
  async () => {
    const form = new UiFormElement();
    form.schema = {
      type: "object",
      properties: { rules: { title: "Rules", type: "object", widget: "json", "x-ui-options": { schema: { type: "object", properties: { rate: { type: "number", minimum: 0 } } } } } },
    } as UiSchema;
    form.value = { rules: { rate: -1, tags: ["a"] } };
    document.getElementById("stage")!.append(form);
    try {
      await tick();
      const field = form.querySelector<HTMLElement>("ui-json")!;
      const value = (): unknown => (form.value as Record<string, unknown>)["rules"];
      const row = (p: string): HTMLElement => field.querySelector<HTMLElement>(`[data-ui-pointer="${p}"]`)!;
      if (!row("/rate").hasAttribute("data-ui-bad") || !field.querySelector(".ui-json__problems")!.textContent!.startsWith("/rate:")) throw new Error("schema problem shown");
      const rate = row("/rate").querySelector<HTMLInputElement>('[data-ui-part="value"]')!;
      if (rate.getAttribute("aria-label") !== "Value of /rate") throw new Error(`name: ${rate.getAttribute("aria-label")}`);
      rate.value = "3";
      rate.dispatchEvent(new Event("change"));
      if (JSON.stringify(value()) !== '{"rate":3,"tags":["a"]}' || !field.querySelector<HTMLElement>(".ui-json__problems")!.hidden) throw new Error(`edit: ${JSON.stringify(value())}`);
      row("/tags").querySelector<HTMLButtonElement>('[data-ui-part="add"]')!.click();
      if (document.activeElement !== row("/tags/1").querySelector('[data-ui-part="value"]')) throw new Error("focus on the new item");
      row("").querySelector<HTMLButtonElement>(':scope > .ui-json__row [data-ui-part="add"]')!.click();
      const key = row("/key").querySelector<HTMLInputElement>('[data-ui-part="key"]')!;
      key.value = "zone";
      key.dispatchEvent(new Event("change"));
      if (JSON.stringify(value()) !== '{"rate":3,"tags":["a",""],"zone":""}') throw new Error(`add and rename: ${JSON.stringify(value())}`);
      row("/tags/0").querySelector<HTMLButtonElement>('[data-ui-part="remove"]')!.click();
      if (JSON.stringify(value()) !== '{"rate":3,"tags":[""],"zone":""}') throw new Error(`remove: ${JSON.stringify(value())}`);
      // Kind: zone becomes a number.
      const kind = row("/zone").querySelector<HTMLSelectElement>('[data-ui-part="kind"]')!;
      kind.value = "number";
      kind.dispatchEvent(new Event("change"));
      if ((value() as Record<string, unknown>)["zone"] !== 0) throw new Error("kind");
      // Text: broken JSON keeps the value and says where.
      field.querySelector<HTMLButtonElement>('[data-ui-tab="text"]')!.click();
      const text = field.querySelector<HTMLTextAreaElement>(".ui-json__text")!;
      text.value = '{"rate": 5,}';
      text.dispatchEvent(new Event("input"));
      if ((value() as Record<string, unknown>)["rate"] !== 3) throw new Error("kept while not JSON");
      if (field.querySelector(".ui-json__where")!.textContent !== "Not JSON from line 1, column 12; the value is kept as it was.") throw new Error(`where: ${field.querySelector(".ui-json__where")!.textContent}`);
      text.value = '{"rate": 5}';
      text.dispatchEvent(new Event("input"));
      if (JSON.stringify(value()) !== '{"rate":5}') throw new Error("text applied");
    } finally {
      form.remove();
    }
  },
]);

richTextTests.push([
  "ui-diff: rows by field with schema titles; changed, added, removed marked; long texts by words; only-changed",
  async () => {
    const diff = new UiDiff();
    diff.setAttribute("lang", "en-US");
    diff.schema = { type: "object", properties: { total: { title: "Total", type: "number" }, note: { title: "Note", type: "string" }, lines: { title: "Lines", type: "array", items: { type: "object", properties: { qty: { title: "Quantity", type: "number" } } } } } } as UiSchema;
    diff.previous = { total: 1200, note: "Back door before noon", lines: [{ qty: 1 }], old: true };
    diff.current = { total: 1250, note: "Front door before noon", lines: [{ qty: 2 }], extra: "x" };
    document.getElementById("stage")!.append(diff);
    try {
      const rows = [...diff.querySelectorAll("tbody tr")].map((r) => `${r.getAttribute("data-ui-change")}:${r.querySelector("th")!.firstChild!.textContent}`);
      if (rows.join() !== "changed:Total,changed:Note,changed:Lines › 1 › Quantity,removed:old,added:extra") throw new Error(`rows: ${rows.join()}`);
      const note = diff.querySelectorAll("tbody tr")[1]!;
      if (note.querySelector("del")!.textContent !== "removed: Back" || note.querySelector("ins")!.textContent !== "added: Front") throw new Error(`words: ${note.innerHTML}`);
      if (!diff.querySelector("caption")!.textContent!.includes("(5 changed)")) throw new Error("count");
      if (diff.querySelectorAll("tbody tr")[0]!.querySelector(".ui-diff__after")!.textContent !== "1,250") throw new Error("number format");
      diff.previous = { a: 1, b: 2 };
      diff.current = { a: 1, b: 3 };
      diff.setAttribute("only-changed", "");
      if (diff.querySelectorAll("tbody tr").length !== 1) throw new Error("only changed");
    } finally {
      diff.remove();
    }
  },
]);
