/**
 * ui-mention's text, DOM-free. The value keeps each mention as `@[Label](id)` (the trigger, the
 * label as shown, the id of what it names); the text box shows `@Label`.
 */
export interface UiMention {
  trigger: string;
  id: string;
  label: string;
}

const TOKEN = /([@#])\[([^\]\n]+)\]\(([^)\s]+)\)/g;

/** The text people see, and the mentions in it. */
export function decodeMentions(value: string): { text: string; mentions: UiMention[] } {
  const mentions: UiMention[] = [];
  const text = value.replace(TOKEN, (_, trigger: string, label: string, id: string) => {
    mentions.push({ trigger, id, label });
    return trigger + label;
  });
  return { text, mentions };
}

/** The value of `text`: each known mention, where it still stands whole, as its token. */
export function encodeMentions(text: string, known: readonly UiMention[]): string {
  // Longest labels first, so "Ann Lee" wins over "Ann".
  const list = [...new Map(known.map((m) => [m.trigger + m.label, m])).values()].sort((a, b) => b.label.length - a.label.length);
  if (!list.length) return text;
  const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${list.map((m) => esc(m.trigger + m.label)).join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  const by = new Map(list.map((m) => [m.trigger + m.label, m]));
  return text.replace(re, (whole) => {
    const m = by.get(whole)!;
    return `${m.trigger}[${m.label}](${m.id})`;
  });
}

/** The mentions a value holds (to notify people, or link records). */
export function mentionsOf(value: string): UiMention[] {
  return decodeMentions(value).mentions;
}

/**
 * The mention being typed before the caret: its trigger, where the trigger is, and the text after
 * it. A trigger counts at the start or after a space or bracket; the query has no spaces.
 */
export function mentionQuery(text: string, caret: number, triggers: readonly string[]): { trigger: string; at: number; q: string } | null {
  const before = text.slice(0, caret);
  for (let i = before.length - 1; i >= 0 && i >= before.length - 40; i--) {
    const c = before[i]!;
    if (/\s/.test(c)) return null;
    if (triggers.includes(c) && (i === 0 || /[\s([{"']/.test(before[i - 1]!))) return { trigger: c, at: i, q: before.slice(i + 1) };
  }
  return null;
}
