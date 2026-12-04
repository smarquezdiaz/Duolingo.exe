import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CorruptionRenderer } from '../../src/render/corruption-renderer.js';
import { CorruptionState } from '../../src/state/state-machine.js';

const tokens = JSON.parse(readFileSync(resolve(process.cwd(), 'src/tokens/design-tokens.fallback.json'), 'utf8'));

const ANIMATED_STATES = [CorruptionState.GLITCH, CorruptionState.LAST_LIFE];
const ANIMATION_CLASSES = ['game-area--shake', 'character--glitch', 'red-flash--active'];

// Feature: corrupted-quiz-game, Property 39: Reduced motion replaces animated effects with static changes
describe('Property 39: Reduced motion replaces animated effects with static changes', () => {
  it('applies no animation classes or timers and a static colour change when reduced motion is on', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ANIMATED_STATES),
        fc.array(fc.constantFrom(...ANIMATED_STATES, CorruptionState.CLEAN, CorruptionState.DISTORTION), { maxLength: 3 }),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        (state, priorStates, rnd) => {
          document.body.innerHTML =
            '<div id="root" class="game-area"><div class="character"></div><div class="feedback"></div><div class="timer"></div></div>';
          const root = document.getElementById('root');
          let scheduled = 0;
          const renderer = new CorruptionRenderer(root, tokens, {
            setTimeout: () => ++scheduled,
            clearTimeout: () => {},
            random: () => rnd,
            matchMedia: () => ({ matches: true }),
          });
          for (const p of priorStates) renderer.applyState(p);
          scheduled = 0;
          renderer.applyState(state);

          expect(scheduled).toBe(0);
          expect(renderer.requestFlash()).toBe(false);
          for (const cls of ANIMATION_CLASSES) {
            expect(root.querySelector('.' + cls) || root.classList.contains(cls)).toBeFalsy();
          }
          expect(root.classList.contains('game-area--reduced-motion')).toBe(true);
          // Static colour change: background token is applied as a custom property.
          const expectedBg = tokens.states[state === CorruptionState.GLITCH ? 'glitch' : 'lastLife'].background;
          expect(root.style.getPropertyValue('--state-background')).toBe(expectedBg);
        },
      ),
      { numRuns: 100 },
    );
  });
});
