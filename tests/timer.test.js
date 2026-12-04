import { describe, it, expect } from 'vitest';
import { Timer } from '../src/timer/timer.js';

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

describe('Timer', () => {
  it('counts down with ceil seconds and a 0..1 fraction', () => {
    const clock = fakeClock();
    const timer = new Timer(10, clock);
    timer.start();
    expect(timer.remainingSeconds).toBe(10);
    expect(timer.remainingFraction).toBe(1);
    clock.advance(2500);
    expect(timer.remainingSeconds).toBe(8);
    expect(timer.remainingFraction).toBeCloseTo(0.75);
  });

  it('expires at 0, never goes below 0, and calls onExpire once', () => {
    const clock = fakeClock();
    const timer = new Timer(10, clock);
    let expired = 0;
    timer.start(null, () => expired++);
    clock.advance(25000);
    expect(timer.remainingSeconds).toBe(0);
    expect(timer.isExpired).toBe(true);
    expect(expired).toBe(1);
  });

  it('stop retains the value regardless of further time', () => {
    const clock = fakeClock();
    const timer = new Timer(10, clock);
    timer.start();
    clock.advance(3000);
    timer.stop();
    clock.advance(5000);
    expect(timer.isStopped).toBe(true);
    expect(timer.remainingSeconds).toBe(7);
  });

  it('pause holds the value and resume continues from it', () => {
    const clock = fakeClock();
    const timer = new Timer(10, clock);
    timer.start();
    clock.advance(4000);
    timer.pause();
    clock.advance(5000);
    expect(timer.remainingSeconds).toBe(6);
    timer.resume();
    clock.advance(1000);
    expect(timer.remainingSeconds).toBe(5);
  });

  it('resume is a no-op when stopped or when the held value is 0', () => {
    const clock = fakeClock();
    const stopped = new Timer(10, clock);
    stopped.start();
    clock.advance(1000);
    stopped.stop();
    stopped.resume();
    clock.advance(3000);
    expect(stopped.remainingSeconds).toBe(9);

    const expiring = new Timer(10, clock);
    expiring.start();
    clock.advance(10000);
    expiring.resume();
    clock.advance(1000);
    expect(expiring.remainingSeconds).toBe(0);
    expect(expiring.isExpired).toBe(true);
  });
});
