import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { Timer } from '../../src/timer/timer.js';

// Controllable clock: advance(ms) moves time and fires due interval callbacks.
function fakeClock() {
  let t = 0;
  const intervals = new Map();
  let nextId = 1;
  return {
    now: () => t,
    setInterval: (fn, ms) => {
      const id = nextId++;
      intervals.set(id, { fn, ms, next: t + ms });
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    advance(ms) {
      const end = t + ms;
      for (;;) {
        let due = null;
        for (const [id, iv] of intervals) {
          if (iv.next <= end && (!due || iv.next < due.iv.next)) due = { id, iv };
        }
        if (!due) break;
        t = due.iv.next;
        due.iv.next += due.iv.ms;
        due.iv.fn();
      }
      t = end;
    },
  };
}

// Feature: corrupted-quiz-game, Property 20: Timer counts down and clamps at zero
describe('Property 20: Timer counts down and clamps at zero', () => {
  it('remainingSeconds is non-increasing and stays within 0..duration', () => {
    // **Validates: Requirements 4.1**
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 120 }),
        fc.array(fc.integer({ min: 0, max: 30000 }), { minLength: 1, maxLength: 40 }),
        (duration, advances) => {
          const clock = fakeClock();
          const timer = new Timer(duration, clock);
          timer.start();
          let prev = timer.remainingSeconds;
          expect(prev).toBe(duration);
          for (const ms of advances) {
            clock.advance(ms);
            const cur = timer.remainingSeconds;
            expect(cur).toBeLessThanOrEqual(prev);
            expect(cur).toBeGreaterThanOrEqual(0);
            expect(cur).toBeLessThanOrEqual(duration);
            prev = cur;
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
