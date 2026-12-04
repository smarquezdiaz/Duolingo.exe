import { describe, it, expect, vi } from 'vitest';
import { AudioManager, DISTORTION_BPM, LAST_LIFE_BPM } from '../src/audio/audio-manager.js';
import { FakeAudioBackend, SOUND_IDS } from '../src/audio/audio-backend.js';
import { CorruptionState } from '../src/state/state-machine.js';

/** Manual scheduler: timers fire only when advance() is called. */
function makeScheduler() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    advance(ms) {
      const target = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
      }
      now = target;
    },
    get pending() { return timers.size; }
  };
}

async function setup(opts = {}) {
  const backend = opts.backend ?? new FakeAudioBackend();
  const scheduler = makeScheduler();
  const logger = { error: vi.fn() };
  const manager = new AudioManager({ backend, scheduler, logger, random: () => 0.5, ...opts.manager });
  await manager.loaded;
  if (!opts.locked) manager.unlock();
  return { manager, backend, scheduler, logger };
}

describe('AudioManager', () => {
  it('requests each of the eight sounds on the backend', async () => {
    const { manager, backend } = await setup();
    for (const id of SOUND_IDS) manager.play(id);
    expect(backend.playCalls.map((c) => c.soundId)).toEqual([...SOUND_IDS]);
  });

  it('defers playback until the first user interaction', async () => {
    const { manager, backend } = await setup({ locked: true });
    manager.play('correct');
    expect(backend.playCalls).toHaveLength(0);
    manager.unlock();
    expect(backend.playCalls.map((c) => c.soundId)).toEqual(['correct']);
  });

  it('logs one error naming a failed sound and keeps other sounds playable', async () => {
    const { manager, backend, logger } = await setup({
      backend: new FakeAudioBackend({ failLoad: ['tick'] })
    });
    manager.play('tick');
    manager.play('tick');
    manager.play('correct');
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error.mock.calls[0][0]).toContain('tick');
    expect(backend.playCalls.map((c) => c.soundId)).toEqual(['correct']);
  });

  it('plays the error sound once in Calm and nothing looping', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.CALM);
    expect(backend.playCalls.map((c) => c.soundId)).toEqual(['incorrect']);
    expect(backend.playCalls.some((c) => c.loop)).toBe(false);
  });

  it('pitches good feedback down 2-4 semitones and loops heartbeat at 80-100 BPM in Distortion', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.DISTORTION);
    manager.play('correct');
    const loop = backend.playCalls.find((c) => c.loop);
    expect(loop.soundId).toBe('heartbeat');
    expect(DISTORTION_BPM).toBeGreaterThanOrEqual(80);
    expect(DISTORTION_BPM).toBeLessThanOrEqual(100);
    const correct = backend.playCalls.find((c) => c.soundId === 'correct');
    expect(correct.pitchShift).toBeLessThanOrEqual(-2);
    expect(correct.pitchShift).toBeGreaterThanOrEqual(-4);
  });

  it('uses a louder, faster heartbeat in Last_Life than in Distortion', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.DISTORTION);
    manager.onStateChange(CorruptionState.LAST_LIFE);
    const [dist, last] = backend.playCalls.filter((c) => c.loop);
    expect(last.volume).toBeGreaterThan(dist.volume);
    expect(last.playbackRate).toBeGreaterThan(dist.playbackRate);
    expect(LAST_LIFE_BPM).toBeGreaterThan(DISTORTION_BPM);
    expect(backend.stopCalls.filter((c) => c.soundId === 'heartbeat')).toHaveLength(1);
  });

  it('plays a whisper or scream every 8-15 s in Last_Life without overlap', async () => {
    const { manager, backend, scheduler } = await setup();
    manager.onStateChange(CorruptionState.LAST_LIFE);
    const clips = () => backend.playCalls.filter((c) => !c.loop);
    scheduler.advance(11499);
    expect(clips()).toHaveLength(0);
    scheduler.advance(2);
    expect(clips()).toHaveLength(1);
    expect(['whisper', 'scream']).toContain(clips()[0].soundId);
    scheduler.advance(11500);
    expect(clips()).toHaveLength(2);
  });

  it('stops loops and clips and plays the jumpscare on Game_Over', async () => {
    const { manager, backend, scheduler } = await setup();
    manager.onStateChange(CorruptionState.LAST_LIFE);
    manager.onStateChange(CorruptionState.GAME_OVER);
    expect(backend.activeHandles.map((h) => h.soundId)).toEqual(['jumpscare']);
    expect(scheduler.pending).toBe(0);
  });

  it('silences playing loops when muted and resumes them when unmuted', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.DISTORTION);
    manager.setMuted(true);
    expect(backend.activeHandles).toHaveLength(0);
    manager.play('correct');
    expect(backend.playCalls.at(-1).volume).toBe(0);
    manager.setMuted(false);
    expect(backend.activeHandles.map((h) => h.soundId)).toContain('heartbeat');
    manager.play('tick');
    expect(backend.playCalls.at(-1).volume).toBe(1);
  });

  it('stopAllLoops stops every loop', async () => {
    const { manager, backend } = await setup();
    manager.playLoop('heartbeat', { bpm: 90 });
    manager.stopAllLoops();
    expect(backend.activeHandles).toHaveLength(0);
  });

  it('has an inventory of exactly the eight required sounds, all loaded at startup', async () => {
    const { backend } = await setup();
    expect([...SOUND_IDS].sort()).toEqual(
      ['correct', 'heartbeat', 'incorrect', 'jumpscare', 'levelComplete', 'scream', 'tick', 'whisper']
    );
    expect(backend.loadCalls.map((c) => c.soundId).sort()).toEqual([...SOUND_IDS].sort());
  });

  it('requests no sounds on entering Clean or Glitch', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.CLEAN);
    manager.onStateChange(CorruptionState.GLITCH);
    expect(backend.playCalls).toHaveLength(0);
  });

  it('requests exactly the jumpscare on Game_Over', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.GAME_OVER);
    expect(backend.playCalls.map((c) => c.soundId)).toEqual(['jumpscare']);
  });

  it('requests only the heartbeat loop on entering Distortion', async () => {
    const { manager, backend } = await setup();
    manager.onStateChange(CorruptionState.DISTORTION);
    expect(backend.playCalls.map((c) => c.soundId)).toEqual(['heartbeat']);
  });

  it('stops loops and clip scheduling when a Run resets to Clean (Menu)', async () => {
    const { manager, backend, scheduler } = await setup();
    manager.onStateChange(CorruptionState.LAST_LIFE);
    manager.onStateChange(CorruptionState.CLEAN);
    expect(backend.activeHandles).toHaveLength(0);
    expect(scheduler.pending).toBe(0);
    scheduler.advance(60000);
    expect(backend.playCalls.filter((c) => !c.loop)).toHaveLength(0);
  });

  it('does not throw when every sound fails to load and logs each failure', async () => {
    const backend = new FakeAudioBackend({ failLoad: SOUND_IDS });
    const { manager, logger } = await setup({ backend });
    expect(() => {
      for (const id of SOUND_IDS) manager.play(id);
      manager.onStateChange(CorruptionState.LAST_LIFE);
      manager.onStateChange(CorruptionState.GAME_OVER);
    }).not.toThrow();
    expect(logger.error).toHaveBeenCalledTimes(SOUND_IDS.length);
    expect(backend.playCalls).toHaveLength(0);
  });

  it('rejects an invalid Corruption_State', async () => {
    const { manager } = await setup();
    expect(() => manager.onStateChange('Bogus')).toThrow(RangeError);
  });
});
