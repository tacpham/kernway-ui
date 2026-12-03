/**
 * How hard a password is to guess, from 0 (very weak) to 4 (strong). An estimate made in the browser
 * with no word lists beyond a short one: it counts the character pool and the length, and takes
 * away what guessers try first (repeats, runs such as "abcd" or "4321", keyboard rows, the most
 * common passwords, the person's own name or email). It is advice shown while typing, not a rule:
 * an app that needs a floor adds `minLength` or a named rule, and the server checks it again.
 */

/** 0 very weak, 1 weak, 2 fair, 3 good, 4 strong. */
export type UiStrength = 0 | 1 | 2 | 3 | 4;

export const UI_STRENGTH_LEVELS = ["veryWeak", "weak", "fair", "good", "strong"] as const;

const COMMON = new Set([
  "password", "passw0rd", "123456", "12345678", "123456789", "1234567890", "qwerty", "qwertyuiop", "abc123",
  "111111", "000000", "letmein", "welcome", "admin", "administrator", "iloveyou", "monkey", "dragon", "football",
  "baseball", "sunshine", "princess", "master", "shadow", "superman", "trustno1", "login", "changeme", "secret",
]);

const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz"];

/** Bits per character for the kinds of characters used. */
function poolBits(p: string): number {
  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26;
  if (/[A-Z]/.test(p)) pool += 26;
  if (/\d/.test(p)) pool += 10;
  if (/[!-/:-@[-`{-~ ]/.test(p)) pool += 33;
  if (/[^\x00-\x7f]/.test(p)) pool += 100;
  return Math.log2(Math.max(pool, 2));
}

/** True when b follows a on a keyboard row or in the alphabet/digits, either way. */
function adjacent(a: string, b: string): boolean {
  return ROWS.some((row) => {
    const i = row.indexOf(a);
    return i >= 0 && (row[i + 1] === b || row[i - 1] === b);
  });
}

/**
 * The length that counts: a character repeating the one before, or continuing a run
 * ("abc", "321", "qwe"), adds a quarter of a character instead of one.
 */
function effectiveLength(p: string): number {
  const s = p.toLowerCase();
  let n = s.length > 0 ? 1 : 0;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1] as string;
    const b = s[i] as string;
    n += a === b || adjacent(a, b) ? 0.25 : 1;
  }
  return n;
}

/** Removes the parts a guesser starts from: common passwords and the person's own words. */
function strip(p: string, personal: string[]): string {
  let s = p.toLowerCase();
  const words = [...COMMON, ...personal.flatMap((w) => w.toLowerCase().split(/[^\p{L}\p{N}]+/u))].filter((w) => w.length >= 3);
  for (const w of words.sort((x, y) => y.length - x.length)) s = s.split(w).join("\u0001");
  return s;
}

/**
 * The score of `password`. `personal`: other values of the same form (name, email…) that make a
 * weak password when they appear in it.
 */
export function passwordStrength(password: string, personal: string[] = []): UiStrength {
  if (password === "") return 0;
  if (COMMON.has(password.toLowerCase())) return 0;
  const left = strip(password, personal);
  // Every removed word still costs a guesser a few tries: one marker counts as one character.
  const bits = effectiveLength(left) * poolBits(password);
  if (bits < 28) return 0;
  if (bits < 40) return 1;
  if (bits < 60) return 2;
  if (bits < 80) return 3;
  return 4;
}
