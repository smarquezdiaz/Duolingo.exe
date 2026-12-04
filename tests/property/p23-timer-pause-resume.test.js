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

// Feature: corrupted-quiz-game, Property 23: Pause/resume preserves held value and honors resume guards
// **Validates: Requirements 4.7, 4.8**
describe('Property 23: Pause/resume preserves held value and honors resume guards', () => {
  it('held value does not decrease while paused, and resume continues from it', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 60 }),
        fc.integer({ min: 0, max: 4000 }),
        fc.integer({ min: 0, max: 100000 }),
        fc.integer({ min: 0, max: 900 }),
        (duration, before, pausedFor, after) => {
          const clock = fakeClock();
          const timer = new Timer(duration, clock);
          timer.start();
          clock.advance(before);
          timer.pause();
          const heldSeconds = timer.remainingSeconds;
          const heldFraction = timer.remainingFraction;
          clock.advance(pausedFor);
          expect(timer.remainingSeconds).toBe(heldSeconds);
          expect(timer.remainingFraction).toBe(heldFraction);
          expect(timer.isExpired).toBe(false);

          timer.resume();
          expect(timer.remainingFraction).toBe(heldFraction);
          clock.advance(after);
          expect(timer.remainingFraction).toBeLessThanOrEqual(heldFraction);
          const expected = Math.max(0, duration * 1000 * heldFraction - after);
          expect(timer.remainingFraction * duration * 1000).toBeCloseTo(expected, 3);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('resume is a no-op when the held value is 0', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 30 }),
        fc.integer({ min: 0, max: 50000 }),
        fc.integer({ min: 0, max: 50000 }),
        (duration, extra, later) => {
          const clock = fakeClock();
          const timer = new Timer(duration, clock);
          timer.start();
          clock.advance(duration * 1000 + extra);
          expect(timer.remainingSeconds).toBe(0);
          timer.pause();
          timer.resume();
          clock.advance(later);
          expect(timer.remainingSeconds).toBe(0);
          expect(timer.isExpired).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('resume is a no-op when the timer is stopped', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 60 }),
        fc.integer({ min: 0, max: 4000 }),
        fc.integer({ min: 0, max: 100000 }),
        (duration, before, later) => {
          const clock = fakeClock();
          const timer = new Timer(duration, clock);
          timer.start();
          clock.advance(before);
          timer.stop();
          const held = timer.remainingFraction;
          timer.pause();
          timer.resume();
          clock.advance(later);
          expect(timer.isStopped).toBe(true);
          expect(timer.remainingFraction).toBe(held);
        },
      ),
      { numRuns: 100 },
    );
  });
});
