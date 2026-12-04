// Generates src/tokens/design-tokens.json from the Figma file through the Figma MCP.
// On MCP unavailable, timeout or error: any existing token file is left untouched and
// the script exits 0 (the game then uses design-tokens.fallback.json at runtime).
//
// Usage: node scripts/generate-tokens.js
// Env:   FIGMA_MCP_URL (default https://mcp.figma.com/mcp), FIGMA_MCP_TOKEN (bearer token)
import { writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const FIGMA_FILE_URL = 'https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween';
export const TIMEOUT_MS = 30_000;
export const OUTPUT_PATH = fileURLToPath(new URL('../src/tokens/design-tokens.json', import.meta.url));

/** Default MCP client: calls the Figma MCP `get_variable_defs` tool over HTTP JSON-RPC. */
export async function fetchFigmaVariables({ signal, env = process.env } = {}) {
  const url = env.FIGMA_MCP_URL || 'https://mcp.figma.com/mcp';
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (env.FIGMA_MCP_TOKEN) headers.authorization = `Bearer ${env.FIGMA_MCP_TOKEN}`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'get_variable_defs', arguments: { fileUrl: FIGMA_FILE_URL } }
    })
  });
  if (!res.ok) throw new Error(`Figma MCP responded with HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`Figma MCP error: ${body.error.message ?? 'unknown'}`);
  const text = body.result?.content?.find((c) => c.type === 'text')?.text;
  return typeof text === 'string' ? JSON.parse(text) : body.result;
}

/** Maps a flat variable map (e.g. {"color/primary": "#fff"}) into the DesignTokens shape. */
export function toDesignTokens(vars) {
  const tokens = {
    color: {},
    typography: { fontFamily: {}, fontSize: {} },
    spacing: {},
    radius: {},
    character: {},
    states: {}
  };
  if (!vars || typeof vars !== 'object') throw new Error('Figma returned no variables');
  for (const [name, value] of Object.entries(vars)) {
    const parts = name.split('/').map((p) => p.trim()).filter(Boolean);
    const [group, ...rest] = parts;
    const key = rest.join('-') || group;
    const g = (group || '').toLowerCase();
    if (g.startsWith('color')) tokens.color[key] = value;
    else if (g.startsWith('spacing')) tokens.spacing[key] = value;
    else if (g.startsWith('radius') || g.startsWith('radii')) tokens.radius[key] = value;
    else if (g.startsWith('font') && /family/i.test(name)) tokens.typography.fontFamily[key] = value;
    else if (g.startsWith('font') || g.startsWith('typography')) tokens.typography.fontSize[key] = value;
  }
  const { color, typography, spacing, radius } = tokens;
  if (![color, typography.fontFamily, spacing, radius].every((o) => Object.keys(o).length > 0)) {
    throw new Error('Figma variables are missing colors, typography, spacing or radii');
  }
  return tokens;
}

/**
 * @param {{fetchVariables?: Function, outputPath?: string, timeoutMs?: number, log?: Function}} [opts]
 * @returns {Promise<{written: boolean, reason?: string}>} never rejects
 */
export async function generateTokens(opts = {}) {
  const fetchVariables = opts.fetchVariables ?? fetchFigmaVariables;
  const outputPath = opts.outputPath ?? OUTPUT_PATH;
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const log = opts.log ?? ((m) => console.warn(m));
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Figma MCP did not respond within ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    const vars = await Promise.race([fetchVariables({ signal: controller.signal }), timeout]);
    const json = JSON.stringify(toDesignTokens(vars), null, 2) + '\n';
    const tmp = `${outputPath}.tmp`;
    await writeFile(tmp, json); // write-then-rename keeps the old file intact on failure
    await rename(tmp, outputPath);
    return { written: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    log(`[generate-tokens] Using fallback tokens; existing token file left unchanged (${reason})`);
    return { written: false, reason };
  } finally {
    clearTimeout(timer);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await generateTokens();
  process.exit(0);
}
