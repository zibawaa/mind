/**
 * Mind Security & Trust-Boundary Helpers (Frontend + Shared)
 * - Strict CSP injection & HTML tag stripping for sandboxed mockup iframes
 * - Safe localhost-only URL validation for live dev-server embeds
 * - Invisible Unicode stealth prompt-injection stripping
 * - SVG sanitization for uploaded images
 */

const MOCKUP_CSP_META =
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;">`;

/** Strips invisible BiDi overrides and Unicode Tag-Block stealth prompt chars */
export function stripStealthUnicode(input: string): string {
  return input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[\u{E0000}-\u{E007F}]/gu, '');
}

/**
 * Hardens agent-generated mockup HTML against script execution, meta-refresh redirects,
 * external image/CSS exfiltration beacons, and base-tag hijacking.
 */
export function sanitizeMockupHtml(rawHtml: string, hideScrollbars = false): string {
  const cleaned = stripStealthUnicode(rawHtml)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<script[^>]*>/gi, '')
    .replace(/<base[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  const scrollbarCss = hideScrollbars
    ? '<style>html{color-scheme:dark}html,body{overflow:hidden!important;scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}</style>'
    : '<style>html{color-scheme:dark;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,0.16) transparent}::-webkit-scrollbar{width:6px;height:6px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.16);border-radius:3px}</style>';
  const injectedHead = `${MOCKUP_CSP_META}${scrollbarCss}`;

  if (/<head[^>]*>/i.test(cleaned)) {
    return cleaned.replace(/<head[^>]*>/i, (m) => `${m}${injectedHead}`);
  }
  if (/<html[^>]*>/i.test(cleaned)) {
    return cleaned.replace(/<html[^>]*>/i, (m) => `${m}<head>${injectedHead}</head>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8">${injectedHead}</head><body>${cleaned}</body></html>`;
}

/** Strict localhost-only check for opt-in Live Dev Server preview cards */
export function isAllowedLocalEmbedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/** Strips active script/foreignObject/event vectors from uploaded SVG data URLs */
export function sanitizeSvgText(svg: string): string {
  return stripStealthUnicode(svg)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*["']\s*(?:javascript:|https?:|\/\/)[^"']*["']/gi, '');
}

/** Extracts @claude / @chatgpt / @gemini / @deepseek / @local mentions from text */
export function extractAgentMentions(text: string): readonly string[] {
  const matches = text.match(/@(claude|chatgpt|gpt|gemini|deepseek|local)\b/gi);
  if (!matches) return [];
  const norm = new Set<string>();
  for (const m of matches) {
    const p = m.slice(1).toLowerCase();
    norm.add(p === 'gpt' ? 'chatgpt' : p);
  }
  return Array.from(norm);
}
