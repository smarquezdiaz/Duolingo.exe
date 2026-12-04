import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CorruptionRenderer, MAX_FLASHES_PER_SECOND } from '../../src/render/corruption-renderer.js';

const tokens = JSON.parse(readFileSync(resolve(process.cwd(), 'src/tokens/design-tokens.fallback.json'), 'utf8'));

// Feature: corrupted-quiz-game, Property 40: Flash rate is capped
describe('Property 40: Flash rate is capped', () => {
  it('renders at most 3 flashes within any sliding one-second window', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 400 }), { minLength: 1, maxLength: 60 }),
        (gaps) => {
          document.body.innerHTML = '<div id="root" class="game-area"><div class="character"></div></div>';
          const root = document.getElementById('root');
          let clock = 0;
          const renderer = new CorruptionRenderer(root, tokens, {
            setTimeout: () => 0,
            clearTimeout: () => {},
            random: () => 0.5,
            now: () => clock,
            matchMedia: () => ({ matches: false }),
          });

          const rendered = [];
          for (const gap of gaps) {
            clock += gap;
            if (renderer.requestFlash()) rendered.push(clock);
          }

          // Any window of length < 1000 ms may hold at most MAX_FLASHES_PER_SECOND rendered flashes.
          for (let i = 0; i + MAX_FLASHES_PER_SECOND < rendered.length; i++) {
            expect(rendered[i + MAX_FLASHES_PER_SECOND] - rendered[i]).toBeGreaterThanOrEqual(1000);
          }
          expect(MAX_FLASHES_PER_SECOND).toBe(3);
        },
      ),
      { numRuns: 100 },
    );
  });
});
