import { describe, it, expect } from 'vitest';
import { CorruptionState, StateMachine, stateForErrorCount } from '../src/state/state-machine.js';

describe('StateMachine', () => {
  it('maps each error count from 0 to 5 to its Corruption_State', () => {
    const expected = ['Clean', 'Calm', 'Glitch', 'Distortion', 'Last_Life', 'Game_Over'];
    const sm = new StateMachine();
    expected.forEach((state, count) => {
      expect(sm.errorCount).toBe(count);
      expect(sm.corruptionState).toBe(state);
      sm.registerIncorrectAnswer();
    });
  });

  it('stays at 5 and does not notify when an incorrect answer arrives at the cap', () => {
    const sm = new StateMachine();
    for (let i = 0; i < 5; i++) sm.registerIncorrectAnswer();
    const calls = [];
    sm.subscribe((s, c) => calls.push([s, c]));
    sm.registerIncorrectAnswer();
    expect(sm.errorCount).toBe(5);
    expect(sm.corruptionState).toBe(CorruptionState.GAME_OVER);
    expect(calls).toEqual([]);
  });

  it('leaves state unchanged on a correct answer', () => {
    const sm = new StateMachine();
    sm.registerIncorrectAnswer();
    sm.registerCorrectAnswer();
    expect(sm.errorCount).toBe(1);
    expect(sm.corruptionState).toBe(CorruptionState.CALM);
  });

  it('notifies listeners with state and count on change, and supports unsubscribe', () => {
    const sm = new StateMachine();
    const calls = [];
    const off = sm.subscribe((s, c) => calls.push([s, c]));
    sm.registerIncorrectAnswer();
    off();
    sm.registerIncorrectAnswer();
    expect(calls).toEqual([['Calm', 1]]);
  });

  it('reset returns to Clean and always notifies, even when already Clean', () => {
    const sm = new StateMachine();
    const calls = [];
    sm.subscribe((s, c) => calls.push([s, c]));
    sm.reset();
    sm.registerIncorrectAnswer();
    sm.reset();
    expect(calls).toEqual([['Clean', 0], ['Calm', 1], ['Clean', 0]]);
    expect(sm.errorCount).toBe(0);
  });

  it('rejects out-of-range counts without changing state', () => {
    const sm = new StateMachine();
    sm.registerIncorrectAnswer();
    expect(() => stateForErrorCount(-1)).toThrow(RangeError);
    expect(() => stateForErrorCount(6)).toThrow(RangeError);
    expect(sm.errorCount).toBe(1);
  });
});

describe('stateForErrorCount per value', () => {
  const cases = [
    [0, 'Clean'],
    [1, 'Calm'],
    [2, 'Glitch'],
    [3, 'Distortion'],
    [4, 'Last_Life'],
    [5, 'Game_Over'],
  ];
  for (const [count, state] of cases) {
    it(`returns ${state} for Error_Counter ${count}`, () => {
      expect(stateForErrorCount(count)).toBe(state);
    });
  }

  it('throws RangeError for -1', () => {
    expect(() => stateForErrorCount(-1)).toThrow(RangeError);
  });

  it('throws RangeError for 6', () => {
    expect(() => stateForErrorCount(6)).toThrow(RangeError);
  });
});

describe('StateMachine subscription details', () => {
  it('delivers the new state and count as the payload on each transition', () => {
    const sm = new StateMachine();
    const calls = [];
    sm.subscribe((s, c) => calls.push([s, c]));
    for (let i = 0; i < 5; i++) sm.registerIncorrectAnswer();
    expect(calls).toEqual([
      ['Calm', 1], ['Glitch', 2], ['Distortion', 3], ['Last_Life', 4], ['Game_Over', 5],
    ]);
  });

  it('notifies every subscribed listener and only unsubscribes the one removed', () => {
    const sm = new StateMachine();
    const a = [];
    const b = [];
    const offA = sm.subscribe((s, c) => a.push([s, c]));
    sm.subscribe((s, c) => b.push([s, c]));
    sm.registerIncorrectAnswer();
    offA();
    sm.registerIncorrectAnswer();
    expect(a).toEqual([['Calm', 1]]);
    expect(b).toEqual([['Calm', 1], ['Glitch', 2]]);
  });
});
