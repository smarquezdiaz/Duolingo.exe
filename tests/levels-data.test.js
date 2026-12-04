import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { LevelDataLoader, LevelLoadError } from '../src/quiz/level-data-loader.js';

const data = JSON.parse(readFileSync('src/data/levels.json', 'utf8'));
const levels = data.levels;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('shipped levels.json', () => {
  it('has between 3 and 10 levels numbered consecutively from 1', () => {
    expect(levels.length).toBeGreaterThanOrEqual(3);
    expect(levels.length).toBeLessThanOrEqual(10);
    levels.forEach((l, i) => expect(l.number).toBe(i + 1));
  });

  it('has strictly increasing difficulty', () => {
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i].difficulty).toBeGreaterThan(levels[i - 1].difficulty);
    }
  });

  it('has non-increasing timerDuration within 10-120 seconds', () => {
    levels.forEach((l, i) => {
      expect(l.timerDuration).toBeGreaterThanOrEqual(10);
      expect(l.timerDuration).toBeLessThanOrEqual(120);
      if (i > 0) expect(l.timerDuration).toBeLessThanOrEqual(levels[i - 1].timerDuration);
    });
  });

  it('has at least 5 questions per level and at least lessonLength questions', () => {
    levels.forEach((l) => {
      expect(l.questions.length).toBeGreaterThanOrEqual(5);
      expect(l.questions.length).toBeGreaterThanOrEqual(l.lessonLength);
    });
  });

  it('is valid UTF-8 JSON without replacement characters', () => {
    const raw = readFileSync('src/data/levels.json');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    expect(text).not.toContain('\uFFFD');
    expect(() => JSON.parse(text)).not.toThrow();
  });
  it('has non-empty prompts for every question', () => {
    levels.forEach((l) =>
      l.questions.forEach((q) => {
        expect(typeof q.prompt).toBe('string');
        expect(q.prompt.trim().length).toBeGreaterThan(0);
      })
    );
  });
  it('contains Spanish content with accented characters', () => {
    const texts = levels.flatMap((l) => l.questions.flatMap((q) => [q.prompt, ...q.options]));
    expect(texts.some((t) => /[ñáéíóúü¿¡]/i.test(t))).toBe(true);
  });
  it('has English instruction text in the prompts of every level', () => {
    const english = /\b(the|what|which|word|translate|to|in|is|means?|complete|choose|select|english|spanish|how|fill)\b/i;
    levels.forEach((l) => {
      expect(l.questions.length).toBeGreaterThan(0);
      expect(l.questions.some((q) => english.test(q.prompt))).toBe(true);
    });
  });
  it('has non-empty unique string options for every question', () => {
    levels.forEach((l) =>
      l.questions.forEach((q) => {
        q.options.forEach((o) => {
          expect(typeof o).toBe('string');
          expect(o.trim().length).toBeGreaterThan(0);
        });
        expect(new Set(q.options).size).toBe(q.options.length);
      })
    );
  });
  it('loads through LevelDataLoader without errors', async () => {
    const loaded = await new LevelDataLoader(data).load();
    expect(loaded.length).toBe(levels.length);
  });
});

describe('LevelDataLoader error cases', () => {
  it('throws LevelLoadError when the levels file is missing', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
    await expect(new LevelDataLoader('src/data/missing.json').load()).rejects.toBeInstanceOf(LevelLoadError);
  });

  it('throws LevelLoadError when a required field is missing', async () => {
    const broken = structuredClone(data);
    delete broken.levels[0].lessonLength;
    await expect(new LevelDataLoader(broken).load()).rejects.toBeInstanceOf(LevelLoadError);
  });

  it.each([0, -1, 2.5, '5', null])('throws LevelLoadError for invalid lessonLength %s', async (value) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = structuredClone(data);
    broken.levels[0].lessonLength = value;
    await expect(new LevelDataLoader(broken).load()).rejects.toBeInstanceOf(LevelLoadError);
  });
});
