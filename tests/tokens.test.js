// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadTokens, isValidTokens } from '../src/tokens/token-loader.js';
import { generateTokens } from '../scripts/generate-tokens.js';

const validTokens = { color: { a: '#fff' }, typography: {}, spacing: {}, radius: {} };
const fallbackTokens = { color: { a: '#f0f' }, typography: {}, spacing: {}, radius: {}, tag: 'fallback' };

// Reader backed by an in-memory map; missing keys reject like a failed fetch.
const readerFor = (files) => async (url) => {
  if (!(url in files)) throw new Error(`HTTP 404 for ${url}`);
  const value = files[url];
  if (value instanceof Error) throw value;
  return value;
};

describe('token loader', () => {
  it('uses the generated tokens when the main file is valid', async () => {
    const readJson = readerFor({ main: validTokens, fb: fallbackTokens });
    const result = await loadTokens({ readJson, tokenUrl: 'main', fallbackUrl: 'fb' });
    expect(result).toEqual({ tokens: validTokens, source: 'generated' });
  });

  it('falls back when the main file is missing', async () => {
    const readJson = readerFor({ fb: fallbackTokens });
    const result = await loadTokens({ readJson, tokenUrl: 'main', fallbackUrl: 'fb' });
    expect(result).toEqual({ tokens: fallbackTokens, source: 'fallback' });
  });

  it('falls back when the main file is malformed JSON', async () => {
    const readJson = readerFor({ main: new SyntaxError('Unexpected token'), fb: fallbackTokens });
    const result = await loadTokens({ readJson, tokenUrl: 'main', fallbackUrl: 'fb' });
    expect(result.source).toBe('fallback');
    expect(result.tokens).toBe(fallbackTokens);
  });

  it.each([null, [], 'text', 42, { color: {} }, { ...validTokens, spacing: null }])(
    'falls back when the main file parses but is not a valid token object (%j)',
    async (bad) => {
      expect(isValidTokens(bad)).toBe(false);
      const readJson = readerFor({ main: bad, fb: fallbackTokens });
      const result = await loadTokens({ readJson, tokenUrl: 'main', fallbackUrl: 'fb' });
      expect(result.source).toBe('fallback');
    }
  );
});

describe('token generation failure paths', () => {
  async function withTempDir(fn) {
    const dir = await mkdtemp(join(tmpdir(), 'tokens-test-'));
    try {
      await fn(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  it('leaves an existing token file unchanged when the MCP times out', async () => {
    await withTempDir(async (dir) => {
      const outputPath = join(dir, 'design-tokens.json');
      const original = '{"color":{"keep":"#123456"}}\n';
      await writeFile(outputPath, original);
      const logs = [];
      const never = () => new Promise(() => {});

      const result = await generateTokens({
        fetchVariables: never,
        outputPath,
        timeoutMs: 20,
        log: (m) => logs.push(m)
      });

      expect(result.written).toBe(false);
      expect(result.reason).toMatch(/20 ms/);
      expect(await readFile(outputPath, 'utf8')).toBe(original);
      expect(await readdir(dir)).toEqual(['design-tokens.json']);
      expect(logs).toHaveLength(1);
    });
  });

  it('leaves an existing token file unchanged when the MCP returns an error', async () => {
    await withTempDir(async (dir) => {
      const outputPath = join(dir, 'design-tokens.json');
      await writeFile(outputPath, 'previous');
      const result = await generateTokens({
        fetchVariables: async () => {
          throw new Error('boom');
        },
        outputPath,
        timeoutMs: 1000,
        log: () => {}
      });
      expect(result).toEqual({ written: false, reason: 'boom' });
      expect(await readFile(outputPath, 'utf8')).toBe('previous');
    });
  });

  it('does not create a token file when generation fails and none existed', async () => {
    await withTempDir(async (dir) => {
      const outputPath = join(dir, 'design-tokens.json');
      const result = await generateTokens({
        fetchVariables: () => new Promise(() => {}),
        outputPath,
        timeoutMs: 20,
        log: () => {}
      });
      expect(result.written).toBe(false);
      expect(await readdir(dir)).toEqual([]);
    });
  });
});

describe('Figma Menu design tokens', () => {
  const readTokenFile = async (name) =>
    JSON.parse(await readFile(new URL(`../src/tokens/${name}`, import.meta.url), 'utf8'));

  it.each(['design-tokens.json', 'design-tokens.fallback.json'])(
    '%s exposes the new Menu token groups and stays valid',
    async (name) => {
      const t = await readTokenFile(name);
      expect(isValidTokens(t)).toBe(true);
      expect(t.color).toMatchObject({
        brandGreen: '#58cc02',
        brandGreenDark: '#3d9900',
        star: '#ffcc29',
        cardBg: '#edf9e5',
        pageBg: '#f7f9f6',
        lockedBg: '#f7f8f6',
        textDark: '#243320'
      });
      expect(t.color.brandRed).toBeTruthy();
      expect(t.color.brandRedGlow).toBeTruthy();
      expect(t.typography.fontWeight.bold).toBe('700');
      expect(t.typography.letterSpacing).toBeTruthy();
      expect(t.radius.card).toBe('28px');
      expect(t.radius.button).toBe('16px');
      expect(t.shadow.wordmark).toBeTruthy();
      expect(t.button.primary.ledgeColor).toBe('#3d9900');
      expect(t.button.secondary.fill).toBe('#ffffff');
      for (const k of ['current', 'unlocked', 'locked']) expect(t.levelRow[k].fill).toBeTruthy();
      expect(t.levelRow.locked.fill).toBe(t.color.lockedBg);
      expect(Object.keys(t.states)).toEqual(['clean', 'calm', 'glitch', 'distortion', 'lastLife', 'gameOver']);
      expect(t.character.clean.image).toBeTruthy();
    }
  );

  it('applyTokens exposes the new groups as CSS custom properties', async () => {
    const { applyTokens } = await import('../src/app.js');
    const props = {};
    const element = { style: { setProperty: (k, v) => (props[k] = v) } };
    applyTokens(await readTokenFile('design-tokens.json'), element);
    expect(props['--color-brand-green']).toBe('#58cc02');
    expect(props['--color-primary']).toBeTruthy();
    expect(props['--radius-card']).toBe('28px');
    expect(props['--font-weight-bold']).toBe('700');
    expect(props['--letter-spacing-eyebrow']).toBe('1.1px');
    expect(props['--button-primary-ledge-color']).toBe('#3d9900');
    expect(props['--level-row-locked-fill']).toBe('#f7f8f6');
    expect(props['--shadow-wordmark']).toBeTruthy();
  });
});
