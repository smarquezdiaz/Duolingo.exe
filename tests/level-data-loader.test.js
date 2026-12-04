import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LevelDataLoader,
  LevelLoadError,
  validateLevels,
  validateQuestion
} from '../src/quiz/level-data-loader.js';

const q = (id, extra = {}) => ({ id, prompt: `P ${id}`, options: ['a', 'b'], correctOptionIndex: 0, difficulty: 1, ...extra });
const level = (n, extra = {}) => ({
  number: n,
  difficulty: n,
  timerDuration: 60 - n,
  lessonLength: 5,
  questions: [1, 2, 3, 4, 5].map((i) => q(`l${n}-${i}`, { difficulty: n })),
  ...extra
});

afterEach(() => vi.restoreAllMocks());

describe('validateQuestion', () => {
  it('accepts a well-formed question', () => {
    expect(validateQuestion(q('a')).valid).toBe(true);
  });
  it('rejects fewer than 2 options, no correct option and multiple correct options', () => {
    expect(validateQuestion(q('a', { options: ['x'] })).violation).toMatch(/fewer than 2/);
    expect(validateQuestion(q('a', { correctOptionIndex: 5 })).violation).toMatch(/no correct/);
    expect(validateQuestion(q('a', { correctOptionIndex: [0, 1] })).violation).toMatch(/more than one/);
  });
});

describe('validateLevels', () => {
  it('accepts monotonic levels', () => {
    expect(validateLevels([level(1), level(2)]).valid).toBe(true);
  });
  it('rejects non-increasing difficulty and increasing timer', () => {
    expect(validateLevels([level(2), level(2, { number: 3 })]).valid).toBe(false);
    expect(validateLevels([level(1), level(2, { timerDuration: 100 })]).valid).toBe(false);
  });
  it('rejects non-positive-integer lessonLength', () => {
    expect(validateLevels([level(1, { lessonLength: 0 })]).valid).toBe(false);
    expect(validateLevels([level(1, { lessonLength: 2.5 })]).valid).toBe(false);
  });
});

describe('LevelDataLoader', () => {
  it('loads the shipped levels.json from an in-memory object', async () => {
    const data = JSON.parse(readFileSync('src/data/levels.json', 'utf8'));
    const loader = new LevelDataLoader(data);
    const levels = await loader.load();
    expect(levels.length).toBe(data.levels.length);
    expect(loader.getLevel(1).number).toBe(1);
  });

  it('filters malformed questions and logs level, question and rule', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = level(1, { questions: [...level(1).questions, q('bad', { options: ['x'] })] });
    const loader = new LevelDataLoader({ levels: [bad] });
    const [loaded] = await loader.load();
    expect(loaded.questions.length).toBe(5);
    expect(spy.mock.calls[0][0]).toMatch(/Level 1.*bad.*fewer than 2 options/);
  });

  it('throws LevelLoadError when valid questions are fewer than lessonLength', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const short = level(1, { lessonLength: 8 });
    await expect(new LevelDataLoader({ levels: [short] }).load()).rejects.toBeInstanceOf(LevelLoadError);
  });

  it('throws LevelLoadError for a missing field and a missing source', async () => {
    const noField = level(1);
    delete noField.timerDuration;
    await expect(new LevelDataLoader({ levels: [noField] }).load()).rejects.toBeInstanceOf(LevelLoadError);
    await expect(new LevelDataLoader(undefined).load()).rejects.toBeInstanceOf(LevelLoadError);
  });

  it('throws LevelLoadError when a URL cannot be read', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }));
    await expect(new LevelDataLoader('missing.json').load()).rejects.toBeInstanceOf(LevelLoadError);
    vi.unstubAllGlobals();
  });
});
