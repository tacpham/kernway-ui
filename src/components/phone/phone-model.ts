/**
 * Phone numbers (components.md 9.2), DOM-free: a country's calling code, a number typed the
 * national way or the international way, stored as E.164 ("+84901234567": +, the code, the national
 * number without its trunk 0). Countries that share a code (+1, +7, +44…) list their main one first.
 */
const TABLE =
  "US1 CA1 AG1 AI1 AS1 BB1 BM1 BS1 DM1 DO1 GD1 GU1 JM1 KN1 KY1 LC1 MP1 MS1 PR1 SX1 TC1 TT1 VC1 VG1 VI1 " +
  "RU7 KZ7 EG20 ZA27 GR30 NL31 BE32 FR33 ES34 HU36 IT39 VA39 RO40 CH41 AT43 GB44 GG44 IM44 JE44 DK45 SE46 NO47 SJ47 PL48 DE49 " +
  "PE51 MX52 CU53 AR54 BR55 CL56 CO57 VE58 MY60 AU61 CC61 CX61 ID62 PH63 NZ64 SG65 TH66 JP81 KR82 VN84 CN86 TR90 IN91 PK92 AF93 LK94 MM95 IR98 " +
  "SS211 MA212 EH212 DZ213 TN216 LY218 GM220 SN221 MR222 ML223 GN224 CI225 BF226 NE227 TG228 BJ229 MU230 LR231 SL232 GH233 NG234 TD235 CF236 CM237 CV238 ST239 " +
  "GQ240 GA241 CG242 CD243 AO244 GW245 IO246 SC248 SD249 RW250 ET251 SO252 DJ253 KE254 TZ255 UG256 BI257 MZ258 ZM260 MG261 RE262 YT262 ZW263 NA264 MW265 LS266 BW267 SZ268 KM269 " +
  "SH290 ER291 AW297 FO298 GL299 GI350 PT351 LU352 IE353 IS354 AL355 MT356 CY357 FI358 AX358 BG359 LT370 LV371 EE372 MD373 AM374 BY375 AD376 MC377 SM378 UA380 RS381 ME382 XK383 HR385 SI386 BA387 MK389 " +
  "CZ420 SK421 LI423 FK500 BZ501 GT502 SV503 HN504 NI505 CR506 PA507 PM508 HT509 GP590 BL590 MF590 BO591 GY592 EC593 GF594 PY595 MQ596 SR597 UY598 CW599 BQ599 " +
  "TL670 NF672 BN673 NR674 PG675 TO676 SB677 VU678 FJ679 PW680 WF681 CK682 NU683 WS685 KI686 NC687 TV688 PF689 TK690 FM691 MH692 " +
  "KP850 HK852 MO853 KH855 LA856 BD880 TW886 MV960 LB961 JO962 SY963 IQ964 KW965 SA966 YE967 OM968 PS970 AE971 IL972 BH973 QA974 BT975 MN976 NP977 TJ992 TM993 AZ994 GE995 KG996 UZ998";

/** Every country and its calling code, the main country of a shared code first. */
export const COUNTRIES: readonly { iso: string; code: string }[] = TABLE.split(" ").map((e) => ({ iso: e.slice(0, 2), code: e.slice(2) }));

/** Countries whose national numbers keep their leading 0 after the code. */
const KEEPS_ZERO = new Set(["IT", "VA", "SM"]);

export const codeOf = (iso: string): string | undefined => COUNTRIES.find((c) => c.iso === iso)?.code;

/** The digits a person typed, the national way: without spaces and signs, without the trunk 0. */
export function nationalDigits(iso: string, text: string): string {
  const digits = text.replace(/\D+/g, "");
  return KEEPS_ZERO.has(iso) ? digits : digits.replace(/^0/, "");
}

/** E.164 from a country and a national number ("" when there is no number). */
export function toE164(iso: string, national: string): string {
  const n = nationalDigits(iso, national);
  return n ? `+${codeOf(iso) ?? ""}${n}` : "";
}

/**
 * An international number ("+84 90 123 4567", "0084…", E.164) → its country and national digits.
 * `prefer` picks among countries that share the code. Null when no code fits.
 */
export function parsePhone(text: string, prefer?: string): { iso: string; national: string } | null {
  const t = text.trim();
  if (!/^(\+|00)/.test(t)) return null;
  const digits = t.replace(/^00/, "").replace(/\D+/g, "");
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    const all = COUNTRIES.filter((c) => c.code === code);
    if (!all.length) continue;
    const iso = all.find((c) => c.iso === prefer)?.iso ?? all[0]!.iso;
    return { iso, national: digits.slice(len) };
  }
  return null;
}

/** National digits grouped to read: "(555) 123-4567" in +1, else groups of 3 with a last 4 or 2. */
export function groupNational(iso: string, national: string): string {
  const d = national;
  if (codeOf(iso) === "1" && d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length <= 4) return d;
  const groups: string[] = [];
  let rest = d;
  while (rest.length > 4) {
    const take = rest.length === 5 ? 2 : 3;
    groups.push(rest.slice(0, take));
    rest = rest.slice(take);
  }
  return [...groups, rest].join(" ");
}

/** The flag of a country, from its two letters (regional indicator symbols). */
export const flagOf = (iso: string): string => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
