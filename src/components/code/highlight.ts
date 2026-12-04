/**
 * Syntax colouring for ui-code (components.md 14.3), DOM-free: text split into tokens of a few
 * kinds, by small per-language rules. It colours; it does not parse (a wrong colour is harmless,
 * the text is never changed).
 */
export type UiTokenKind = "keyword" | "string" | "number" | "comment" | "tag" | "attr" | "property" | "punct" | "text";
export interface UiToken {
  kind: UiTokenKind;
  text: string;
}

interface Language {
  /** Rules tried in order at each place; the first that matches makes a token. */
  rules: [UiTokenKind, RegExp][];
  keywords?: Set<string>;
  /** Keywords match whatever their case (SQL). */
  anyCase?: boolean;
}

const words = (s: string): Set<string> => new Set(s.split(" "));
const JS_WORDS = words(
  "break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new return super switch this throw try typeof var void while with yield async await of static get set true false null undefined as from type interface enum implements private protected public readonly declare namespace keyof satisfies abstract override",
);

const LANGUAGES: Record<string, Language> = {
  js: {
    rules: [
      ["comment", /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y],
      ["string", /`(?:\\[\s\S]|[^\\`])*(?:`|$)|"(?:\\.|[^\\"\n])*(?:"|$)|'(?:\\.|[^\\'\n])*(?:'|$)/y],
      ["number", /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?)\b/y],
      ["text", /[A-Za-z_$][\w$]*/y],
      ["punct", /[{}()[\];,.<>+\-*/%=&|!?:^~@#]+/y],
    ],
    keywords: JS_WORDS,
  },
  json: {
    rules: [
      ["property", /"(?:\\.|[^\\"\n])*"(?=\s*:)/y],
      ["string", /"(?:\\.|[^\\"\n])*(?:"|$)/y],
      ["number", /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y],
      ["keyword", /\b(?:true|false|null)\b/y],
      ["punct", /[{}[\],:]/y],
    ],
  },
  css: {
    rules: [
      ["comment", /\/\*[\s\S]*?(?:\*\/|$)/y],
      ["string", /"(?:\\.|[^\\"\n])*(?:"|$)|'(?:\\.|[^\\'\n])*(?:'|$)/y],
      ["keyword", /@[\w-]+/y],
      ["property", /--?[a-zA-Z][\w-]*(?=\s*:)/y],
      ["number", /-?\d*\.?\d+(?:%|[a-zA-Z]+)?\b/y],
      ["tag", /[.#]?[a-zA-Z][\w-]*/y],
      ["punct", /[{}();:,>+~*[\]=]/y],
    ],
  },
  html: {
    rules: [
      ["comment", /<!--[\s\S]*?(?:-->|$)/y],
      ["tag", /<\/?[a-zA-Z][\w:-]*|\/?>/y],
      ["attr", /[a-zA-Z_:][\w:.-]*(?==)/y],
      ["string", /"[^"]*(?:"|$)|'[^']*(?:'|$)/y],
      ["punct", /=/y],
    ],
  },
  sql: {
    rules: [
      ["comment", /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y],
      ["string", /'(?:''|[^'])*(?:'|$)/y],
      ["property", /"(?:""|[^"])*(?:"|$)/y],
      ["number", /\b\d+(?:\.\d+)?\b/y],
      ["text", /[A-Za-z_][\w$]*/y],
      ["punct", /[(),;.*=<>!+\-/%|]+/y],
    ],
    keywords: words(
      "select from where and or not in is null as join left right inner outer full cross on group by order having limit offset insert into values update set delete create alter drop table index view primary key foreign references unique default distinct union all case when then else end asc desc between like exists with returning true false count sum avg min max cast",
    ),
    anyCase: true,
  },
  python: {
    rules: [
      ["comment", /#[^\n]*/y],
      ["string", /(?:[rbfuRBFU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^\\"\n])*(?:"|$)|'(?:\\.|[^\\'\n])*(?:'|$))/y],
      ["number", /\b(?:0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?j?)\b/y],
      ["text", /[A-Za-z_]\w*/y],
      ["punct", /[{}()[\];,.<>+\-*/%=&|!:^~@]+/y],
    ],
    keywords: words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None self match case"),
  },
};
LANGUAGES["ts"] = LANGUAGES["js"]!;
LANGUAGES["xml"] = LANGUAGES["html"]!;

/** The languages coloured; any other is plain text. */
export const UI_CODE_LANGUAGES = ["js", "ts", "json", "css", "html", "xml", "sql", "python"] as const;

/** `code` as tokens (their texts joined give `code` back exactly). */
export function tokenize(code: string, language: string): UiToken[] {
  const lang = LANGUAGES[language];
  if (!lang) return code ? [{ kind: "text", text: code }] : [];
  const out: UiToken[] = [];
  const push = (kind: UiTokenKind, text: string): void => {
    const last = out.at(-1);
    if (last && last.kind === kind && (kind === "text" || kind === "punct")) last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  outer: while (i < code.length) {
    for (const [kind, re] of lang.rules) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (m && m[0]) {
        let k = kind;
        if (kind === "text" && lang.keywords?.has(lang.anyCase ? m[0].toLowerCase() : m[0])) k = "keyword";
        push(k, m[0]);
        i += m[0].length;
        continue outer;
      }
    }
    push("text", code[i]!);
    i++;
  }
  return out;
}
