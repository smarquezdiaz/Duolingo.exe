import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { AudioManager } from '../../src/audio/audio-manager.js';
import { FakeAudioBackend, SOUND_IDS } from '../../src/audio/audio-backend.js';

const soundId = fc.constantFrom(...SOUND_IDS);

const op = fc.oneof(
  soundId.map((id) => ({ type: 'play', id })),
  fc.record({
    type: fc.constant('loop'),
    id: soundId,
    volume: fc.double({ min: 0.1, max: 1, noNaN: true })
  }),
  fc.boolean().map((muted) => ({ type: 'mute', muted }))
);

async function setup() {
  const backend = new FakeAudioBackend();
  const manager = new AudioManager({
    backend,
    scheduler: { setTimeout: () => 0, clearTimeout: () => {} },
    logger: { error: () => {} },
    random: () => 0.5
  });
  await manager.loaded;
  manager.unlock();
  return { manager, backend };
}

describe('Property 37: audio muting', () => {
  // Feature: corrupted-quiz-game, Property 37: Muting silences all sounds, unmuting restores normal volume
  // **Validates: Requirements 12.5, 12.6**
  it('muted calls produce no audible output and unmuting restores normal volume', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { minLength: 1, maxLength: 40 }), async (ops) => {
        const { manager, backend } = await setup();
        let muted = false;
        const loops = [];
        let callsSeen = 0;
        let callsSinceMute = 0;

        for (const o of ops) {
          if (o.type === 'mute') {
            manager.setMuted(o.muted);
            const wasMuted = muted;
            muted = o.muted;
            const fresh = backend.playCalls.slice(callsSeen);
            callsSeen = backend.playCalls.length;
            if (muted && !wasMuted) {
              // Everything already playing, including loops, is silenced.
              expect(backend.activeHandles).toHaveLength(0);
              expect(fresh).toHaveLength(0);
              callsSinceMute = 0;
            } else if (!muted && wasMuted) {
              // Loops resume at their own normal volume.
              expect(fresh).toHaveLength(loops.length);
              fresh.forEach((c, i) => {
                expect(c.loop).toBe(true);
                expect(c.soundId).toBe(loops[i].id);
                expect(c.volume).toBe(loops[i].volume);
              });
            }
            continue;
          }

          if (o.type === 'play') manager.play(o.id);
          else {
            manager.playLoop(o.id, { volume: o.volume });
            loops.push(o);
          }
          const fresh = backend.playCalls.slice(callsSeen);
          callsSeen = backend.playCalls.length;

          if (muted) {
            // Loops never reach the backend; one-shots arrive at volume 0 only.
            for (const c of fresh) {
              expect(c.loop).toBe(false);
              expect(c.volume).toBe(0);
            }
            callsSinceMute += fresh.length;
            expect(backend.activeHandles).toHaveLength(callsSinceMute);
          } else if (o.type === 'play') {
            expect(fresh).toHaveLength(1);
            expect(fresh[0].soundId).toBe(o.id);
            expect(fresh[0].volume).toBe(1);
          } else {
            expect(fresh).toHaveLength(1);
            expect(fresh[0].loop).toBe(true);
            expect(fresh[0].volume).toBe(o.volume);
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});
