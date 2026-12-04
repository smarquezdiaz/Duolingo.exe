import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { AudioManager } from '../../src/audio/audio-manager.js';
import { FakeAudioBackend, SOUND_IDS } from '../../src/audio/audio-backend.js';

describe('Property 38: failing sound', () => {
  // Feature: corrupted-quiz-game, Property 38: A failing sound does not block other sounds
  // **Validates: Requirements 12.3**
  it('logs one error naming the failing id, skips it, and still plays every other sound', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...SOUND_IDS), async (failingId) => {
        const backend = new FakeAudioBackend({ failLoad: [failingId] });
        const errors = [];
        const manager = new AudioManager({
          backend,
          scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
          logger: { error: (msg) => errors.push(String(msg)) },
          random: () => 0.5
        });
        await manager.loaded;
        manager.unlock();

        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain(`"${failingId}"`);
        expect(manager.unplayableSounds).toEqual([failingId]);

        for (const id of SOUND_IDS) manager.play(id);

        const played = backend.playCalls.map((c) => c.soundId);
        expect(played).not.toContain(failingId);
        const others = SOUND_IDS.filter((id) => id !== failingId);
        expect(played).toEqual(others);
        // Skipping the failed sound logs nothing further.
        expect(errors).toHaveLength(1);
      }),
      { numRuns: 100 }
    );
  });
});
