/**
 * Links and pictures from data (a server's answer, a record, pasted text) pass through `safeUrl`
 * before they reach `href` or `src`, so a `javascript:` (or other script-running) URL never does:
 * web, mail and phone links, relative ones and the page's own `blob:` addresses are kept; with `picture`, base64 PNG/JPEG/GIF/WebP data
 * too. Anything else gives null, and the caller shows plain text instead of a link.
 */
export function safeUrl(url: string, picture = false): string | null {
  const u = url.trim().replace(/[\u0000-\u001f\u007f]/g, "");
  if (!u) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1]?.toLowerCase();
  if (!scheme) return u.startsWith("//") ? null : u;
  // blob: addresses are made by the page's own script (an upload, an export), never by a server.
  if (scheme === "http" || scheme === "https" || scheme === "blob") return u;
  if (!picture && (scheme === "mailto" || scheme === "tel")) return u;
  if (picture && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(u)) return u;
  return null;
}

