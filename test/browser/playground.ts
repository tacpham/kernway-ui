// ui-playground: the form follows the text; meta-validate problems point at their line; syntax errors.
import { UiPlayground } from "../../src/components/playground/ui-playground.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const playgroundTests: [string, () => Promise<void>][] = [
  [
    "ui-playground: a schema becomes a form; problems are listed and select their place; a JSON error shows its line; Tab indents; typed text is re-read",
    async () => {
      const p = new UiPlayground();
      p.lang = "en-US";
      p.schema = { type: "object", properties: { name: { title: "Name", type: "string" } } };
      document.getElementById("stage")!.append(p);
      try {
        const editor = p.querySelector<HTMLTextAreaElement>("textarea")!;
        const report = p.querySelector<HTMLElement>("[role=status]")!;
        await until(() => !!p.querySelector("ui-form input"), "the form");
        if (report.textContent !== "The schema is well formed." || editor.getAttribute("aria-invalid") !== "false") throw new Error(`ok report: ${report.textContent}`);
        // Problems: a wrong type and a misspelt keyword, each pointing at its line.
        p.schema = '{\n  "type": "object",\n  "properties": {\n    "total": { "type": "numbr" },\n    "note": { "type": "string", "x-ui-visibelWhen": {} }\n  }\n}';
        const codes = p.problems.map((x) => x.path);
        if (p.problems.length !== 2 || !codes.includes("/properties/total/type") || !codes.some((c) => c.startsWith("/properties/note"))) throw new Error(`problems: ${JSON.stringify(p.problems)}`);
        const jumps = [...report.querySelectorAll<HTMLButtonElement>(".ui-playground__jump")];
        if (!report.textContent!.startsWith("2 problem(s)") || jumps.length !== 2 || !jumps[0]!.textContent!.startsWith("line 4")) throw new Error(`report: ${report.textContent}`);
        jumps[1]!.click();
        const picked = editor.value.slice(editor.selectionStart, editor.selectionEnd);
        if (document.activeElement !== editor || !picked.startsWith('"x-ui-visibelWhen"')) throw new Error(`selected: ${picked}`);
        if (editor.getAttribute("aria-invalid") !== "true") throw new Error("aria-invalid with problems");
        // A syntax error keeps the last form and says where.
        const fields = p.querySelectorAll("ui-form [path]").length;
        p.schema = '{\n  "type": "object",\n  "properties": {,}\n}';
        if (!/^Not valid JSON \(line 3, column \d+\)/.test(report.textContent!) || p.problems[0]!.code !== "json") throw new Error(`syntax: ${report.textContent}`);
        if (fields === 0 || p.querySelectorAll("ui-form [path]").length !== fields) throw new Error("the last form stays");
        // Typing: Tab indents, the text is read again after a pause and ui-change tells it.
        let told: unknown = null;
        p.addEventListener("ui-change", (e) => (told = (e as CustomEvent<{ schema: unknown }>).detail.schema));
        editor.value = '{"type": "object", "properties": {"age": {"title": "Age", "type": "integer"}}}';
        editor.focus();
        editor.setSelectionRange(0, 0);
        editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
        if (!editor.value.startsWith("  {") || editor.selectionStart !== 2) throw new Error(`Tab: ${editor.value.slice(0, 4)}`);
        await until(() => told !== null, "re-read after typing");
        await until(() => !!p.querySelector('ui-form [path="/age"]'), "the new form");
        editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (document.activeElement === editor) throw new Error("Escape leaves the editor");
      } finally {
        p.remove();
      }
    },
  ],
];
