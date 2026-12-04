import { describe, it, expect } from 'vitest';
import { corruptText, TextCorruptionError } from '../src/text/text-corruptor.js';

const TEXT = 'What is the capital of France?';
const diff = (a, b) => [...a].filter((c, i) => c !== b[i]).length;

describe('corruptText', () => {
  it('returns the input unchanged for Clean, Calm and Glitch', () => {
    for (const s of ['Clean', 'Calm', 'Glitch']) expect(corruptText(TEXT, s, 1)).toBe(TEXT);
  });

  it('is deterministic for the same text, state and seed', () => {
    expect(corruptText(TEXT, 'Distortion', 42)).toBe(corruptText(TEXT, 'Distortion', 42));
    expect(corruptText(TEXT, 'Last_Life', 42)).toBe(corruptText(TEXT, 'Last_Life', 42));
  });

  it('corrupts at most 40% of characters in Distortion', () => {
    const out = corruptText(TEXT, 'Distortion', 3);
    expect(out).not.toBe(TEXT);
    expect(diff(TEXT, out)).toBeLessThanOrEqual(Math.floor(TEXT.length * 0.4));
  });

  it('replaces 40%-70% of characters in Last_Life and preserves length', () => {
    const out = corruptText(TEXT, 'Last_Life', 3);
    expect(out.length).toBe(TEXT.length);
    const d = diff(TEXT, out);
    expect(d).toBeGreaterThanOrEqual(Math.floor(TEXT.length * 0.4));
    expect(d).toBeLessThanOrEqual(Math.floor(TEXT.length * 0.7));
  });

  it('returns an empty string for every state when given an empty string', () => {
    for (const s of ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life']) {
      expect(corruptText('', s, 5)).toBe('');
    }
  });

  it('does not modify the original string and gives identical output on repeated calls', () => {
    const original = `${TEXT}`;
    const first = corruptText(original, 'Last_Life', 9);
    const second = corruptText(original, 'Last_Life', 9);
    expect(original).toBe(TEXT);
    expect(first).toBe(second);
  });

  it('can produce different output for different seeds', () => {
    const outs = new Set([1, 2, 3, 4, 5, 6].map((s) => corruptText(TEXT, 'Last_Life', s)));
    expect(outs.size).toBeGreaterThan(1);
  });

  it('keeps the Distortion ratio bound across many seeds', () => {
    for (let seed = 0; seed < 50; seed++) {
      const out = corruptText(TEXT, 'Distortion', seed);
      expect(out.length).toBe(TEXT.length);
      expect(diff(TEXT, out)).toBeLessThanOrEqual(Math.floor(TEXT.length * 0.4));
    }
  });

  it('keeps the Last_Life ratio bounds across many seeds', () => {
    for (let seed = 0; seed < 50; seed++) {
      const out = corruptText(TEXT, 'Last_Life', seed);
      const d = diff(TEXT, out);
      expect(out.length).toBe(TEXT.length);
      expect(d).toBeGreaterThanOrEqual(Math.floor(TEXT.length * 0.4));
      expect(d).toBeLessThanOrEqual(Math.floor(TEXT.length * 0.7));
    }
  });

  it('handles a 1-character input in every state without exceeding bounds', () => {
    for (const s of ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life']) {
      const out = corruptText('A', s, 7);
      expect(out.length).toBe(1);
      // floor(1 * 0.4) = 0 for Distortion and floor(1 * 0.7) = 0 for Last_Life.
      expect(out).toBe('A');
    }
  });

  it('handles a 10,000-character input within bounds, deterministically', () => {
    const big = 'abcdefghij'.repeat(1000);
    const dist = corruptText(big, 'Distortion', 11);
    expect(dist.length).toBe(big.length);
    expect(diff(big, dist)).toBeLessThanOrEqual(4000);
    expect(dist).toBe(corruptText(big, 'Distortion', 11));

    const last = corruptText(big, 'Last_Life', 11);
    expect(last.length).toBe(big.length);
    const d = diff(big, last);
    expect(d).toBeGreaterThanOrEqual(4000);
    expect(d).toBeLessThanOrEqual(7000);
    expect(last).toBe(corruptText(big, 'Last_Life', 11));
    expect(corruptText(big, 'Clean', 11)).toBe(big);
  });

  it('throws TextCorruptionError on invalid state or null text', () => {
    expect(() => corruptText(TEXT, 'Game_Over', 1)).toThrow(TextCorruptionError);
    expect(() => corruptText(TEXT, undefined, 1)).toThrow(TextCorruptionError);
    expect(() => corruptText(null, 'Clean', 1)).toThrow(TextCorruptionError);
  });
});

describe('corruptText with accented Spanish input (NFC)', () => {
  const SPANISH = '¿Cómo estás? ¡Mañana comeremos pingüinos y canción!'.normalize('NFC');
  it('preserves length exactly and 40%-70% replacement in Last_Life', () => {
    const out = corruptText(SPANISH, 'Last_Life', 7);
    expect(out.length).toBe(SPANISH.length);
    const d = diff(SPANISH, out);
    expect(d).toBeGreaterThanOrEqual(Math.floor(SPANISH.length * 0.4));
    expect(d).toBeLessThanOrEqual(Math.floor(SPANISH.length * 0.7));
  });
  it('respects the 40% bound in Distortion', () => {
    const out = corruptText(SPANISH, 'Distortion', 7);
    expect(diff(SPANISH, out)).toBeLessThanOrEqual(Math.floor(SPANISH.length * 0.4));
  });
  it('is deterministic and leaves the input unchanged', () => {
    const copy = `${SPANISH}`;
    for (const s of ['Distortion', 'Last_Life']) {
      expect(corruptText(SPANISH, s, 5)).toBe(corruptText(SPANISH, s, 5));
    }
    expect(SPANISH).toBe(copy);
  });
  it('preserves length for decomposed (NFD) input in Last_Life', () => {
    const nfd = SPANISH.normalize('NFD');
    expect(corruptText(nfd, 'Last_Life', 3).length).toBe(nfd.length);
  });
});
