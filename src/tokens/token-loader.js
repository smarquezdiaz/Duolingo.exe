// Runtime token loader: uses design-tokens.json when it parses and is valid,
// otherwise design-tokens.fallback.json. Never throws for a missing or broken main file.

export const TOKEN_URL = new URL('./design-tokens.json', import.meta.url).href;
export const FALLBACK_TOKEN_URL = new URL('./design-tokens.fallback.json', import.meta.url).href;

const REQUIRED_SECTIONS = ['color', 'typography', 'spacing', 'radius'];

/** Default reader: fetches a URL and parses it as JSON. */
async function defaultReadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

/** True when the value looks like a usable token object. */
export function isValidTokens(tokens) {
  return (
    tokens !== null &&
    typeof tokens === 'object' &&
    !Array.isArray(tokens) &&
    REQUIRED_SECTIONS.every((k) => tokens[k] && typeof tokens[k] === 'object')
  );
}

/**
 * @param {{readJson?: (url: string) => Promise<unknown>, tokenUrl?: string, fallbackUrl?: string}} [opts]
 *        readJson is injectable for tests.
 * @returns {Promise<{tokens: object, source: 'generated'|'fallback'}>}
 */
export async function loadTokens(opts = {}) {
  const readJson = opts.readJson ?? defaultReadJson;
  const tokenUrl = opts.tokenUrl ?? TOKEN_URL;
  const fallbackUrl = opts.fallbackUrl ?? FALLBACK_TOKEN_URL;
  try {
    const tokens = await readJson(tokenUrl);
    if (isValidTokens(tokens)) return { tokens, source: 'generated' };
  } catch {
    // Missing or malformed main file: fall through silently (no player-facing error).
  }
  return { tokens: await readJson(fallbackUrl), source: 'fallback' };
}
