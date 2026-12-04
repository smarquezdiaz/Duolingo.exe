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

// Feature: corrupted-quiz-game, Property 22: Stopping the timer freezes its value
describe('Property 22: Stopping the timer freezes its value', () => {
  it('keeps remainingSeconds and remainingFraction unchanged after stop() regardless of further time', () => {
    // **Validates: Requirements 4.3**
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 120 }),
        fc.integer({ min: 0, max: 130000 }),
        fc.array(fc.integer({ min: 0, max: 60000 }), { minLength: 1, maxLength: 5 }),
        (duration, elapsedBeforeStop, laterAdvances) => {
          const clock = fakeClock();
          const timer = new Timer(duration, clock);
          timer.start();
          clock.advance(elapsedBeforeStop);
          timer.stop();
          const seconds = timer.remainingSeconds;
          const fraction = timer.remainingFraction;
          for (const ms of laterAdvances) {
            clock.advance(ms);
            expect(timer.remainingSeconds).toBe(seconds);
            expect(timer.remainingFraction).toBe(fraction);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
