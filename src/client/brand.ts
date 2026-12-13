/** League branding, injected by the server into index.html meta tags from redzone.config.json. */
function meta(name: string): string {
  const v = document.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? '';
  return v.startsWith('__RZ_') ? '' : v; // placeholder left in place (Vite dev server)
}
export const BRAND = (meta('rz-brand') || 'FANTASY').toUpperCase();
export const BRAND_SUB = meta('rz-brand-sub').toUpperCase();
export const LEAGUE_NAME = meta('rz-league') || 'Fantasy Football League';
/** Splits the sub line so its last word can be drawn in red, e.g. "LEGENDS FFL" -> ["LEGENDS", "FFL"]. */
export function brandSubParts(): [string, string] {
  const parts = BRAND_SUB.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return ['', parts[0] ?? ''];
  return [parts.slice(0, -1).join(' '), parts[parts.length - 1]];
}
