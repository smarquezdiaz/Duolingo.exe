// Feature: corrupted-quiz-game, Property 34: Selecting a locked level is a no-op
// Validates: Requirements 1.6
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { createApp } from '../../src/app.js';
import { ProgressStore } from '../../src/progress/progress-store.js';

const tokens = JSON.parse(readFileSync('src/tokens/design-tokens.fallback.json'));
const LEVEL_COUNT = 8;
const levels = Array.from({ length: LEVEL_COUNT }, (_, i) => ({ number: i + 1 }));
const KEY = 'corrupted-quiz-game:progress';

function memoryStorage(initial) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; }
  };
}

describe('Property 34: locked level selection', () => {
  it('selecting a locked Level starts no Run and leaves progress and Menu unchanged', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: LEVEL_COUNT - 1 }),
        fc.integer({ min: 1, max: 50 }),
        fc.boolean(),
        (highest, offset, viaButton) => {
          const locked = highest + offset;
          document.body.innerHTML = '<main id="game-area"></main>';
          const root = document.getElementById('game-area');
          const storage = memoryStorage(
            highest > 1 ? { [KEY]: JSON.stringify({ highestUnlockedLevel: highest }) } : {}
          );
          const store = new ProgressStore(storage);
          const startRun = vi.fn();
          const app = createApp({ document, root, tokens, progressStore: store, levels, startRun });
          app.showMenu();

          const htmlBefore = root.innerHTML;
          const storageBefore = JSON.stringify(storage.data);

          const button = document.getElementById(`level-${locked}`);
          if (viaButton && button) button.click();
          else app.selectLevel(locked);

          expect(startRun).not.toHaveBeenCalled();
          expect(store.getHighestUnlockedLevel()).toBe(highest);
          expect(JSON.stringify(storage.data)).toBe(storageBefore);
          expect(document.getElementById('menu')).not.toBeNull();
          expect(root.innerHTML).toBe(htmlBefore);
        }
      ),
      { numRuns: 100 }
    );
  });
});
