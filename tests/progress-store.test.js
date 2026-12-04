import { describe, it, expect } from 'vitest';
import { ProgressStore, PROGRESS_KEY } from '../src/progress/progress-store.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

describe('ProgressStore', () => {
  it('returns 1 when nothing is stored and is available', () => {
    const store = new ProgressStore(memoryStorage());
    expect(store.getHighestUnlockedLevel()).toBe(1);
    expect(store.isUnavailable).toBe(false);
  });

  it('unlocks monotonically and persists across instances', () => {
    const storage = memoryStorage();
    const store = new ProgressStore(storage);
    store.unlockLevel(3);
    store.unlockLevel(2);
    expect(store.getHighestUnlockedLevel()).toBe(3);
    expect(new ProgressStore(storage).getHighestUnlockedLevel()).toBe(3);
  });

  it('reset returns to level 1 and persists', () => {
    const storage = memoryStorage();
    const store = new ProgressStore(storage);
    store.unlockLevel(4);
    store.reset();
    expect(new ProgressStore(storage).getHighestUnlockedLevel()).toBe(1);
  });

  it('returns 1 and flags unavailable when stored data is malformed', () => {
    const store = new ProgressStore(memoryStorage({ [PROGRESS_KEY]: '{bad' }));
    expect(store.getHighestUnlockedLevel()).toBe(1);
    expect(store.isUnavailable).toBe(true);
  });

  it('returns 1 and flags unavailable when reading throws', () => {
    const store = new ProgressStore({
      getItem: () => { throw new Error('denied'); },
      setItem: () => {},
    });
    expect(store.getHighestUnlockedLevel()).toBe(1);
    expect(store.isUnavailable).toBe(true);
  });

  it('continue resumes the last saved level after several unlocks and a reload', () => {
    const storage = memoryStorage();
    const first = new ProgressStore(storage);
    first.unlockLevel(2);
    first.unlockLevel(5);
    const reloaded = new ProgressStore(storage);
    expect(reloaded.getHighestUnlockedLevel()).toBe(5);
    expect(reloaded.isUnavailable).toBe(false);
  });

  it('falls back to level 1 when storage is null', () => {
    const store = new ProgressStore(null);
    expect(store.getHighestUnlockedLevel()).toBe(1);
    expect(store.isUnavailable).toBe(true);
  });

  it('falls back to level 1 when the stored level is not a positive integer', () => {
    for (const bad of ['{"highestUnlockedLevel":0}', '{"highestUnlockedLevel":"3"}', 'null']) {
      const store = new ProgressStore(memoryStorage({ [PROGRESS_KEY]: bad }));
      expect(store.getHighestUnlockedLevel()).toBe(1);
      expect(store.isUnavailable).toBe(true);
    }
  });

  it('keeps the in-memory value when writes throw', () => {
    const store = new ProgressStore({
      getItem: () => null,
      setItem: () => { throw new Error('quota'); },
    });
    store.unlockLevel(3);
    expect(store.getHighestUnlockedLevel()).toBe(3);
    expect(store.isUnavailable).toBe(true);
    store.reset();
    expect(store.getHighestUnlockedLevel()).toBe(1);
  });
});
