import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { Timer } from '../../src/timer/timer.js';

// Minimal controllable clock; the timer is only read, so no intervals need to fire.
function fakeClock() {
  let t = 0;
  return {
    now: () => t,
    setInterval: () => 1,
    clearInterval: () => {},
    advance(ms) {
      t += ms;
    },
  };
}

describe('Timer display formulas', () => {
  // Feature: corrupted-quiz-game, Property 21: Timer display formulas are consistent
  // **Validates: Requirements 4.2**
  it('remainingSeconds == ceil(remaining), remainingFraction == remaining/duration, bar width in 0..100%', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 120 }),
        fc.integer({ min: 0, max: 150000 }),
        (duration, elapsedMs) => {
          const clock = fakeClock();
          const timer = new Timer(duration, clock);
          timer.start();
          clock.advance(elapsedMs);

          const remainingMs = Math.max(0, duration * 1000 - elapsedMs);
          const seconds = timer.remainingSeconds;
          const fraction = timer.remainingFraction;

          expect(Number.isInteger(seconds)).toBe(true);
          expect(seconds).toBe(Math.ceil(remainingMs / 1000));
          expect(fraction).toBeCloseTo(remainingMs / (duration * 1000), 10);
          const width = fraction * 100;
          expect(width).toBeGreaterThanOrEqual(0);
          expect(width).toBeLessThanOrEqual(100);
        },
      ),
      { numRuns: 100 },
    );
  });
});
