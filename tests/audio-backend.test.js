import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { FakeAudioBackend, AudioBackend, SOUND_IDS, SOUND_URLS } from '../src/audio/audio-backend.js';

describe('FakeAudioBackend', () => {
  it('records load calls and marks sounds as loaded', async () => {
    const backend = new FakeAudioBackend();
    await backend.load('tick', 'assets/audio/tick.wav');
    expect(backend.loadCalls).toEqual([{ soundId: 'tick', url: 'assets/audio/tick.wav' }]);
    expect(backend.loaded.has('tick')).toBe(true);
  });

  it('rejects load only for configured failing sound ids', async () => {
    const backend = new FakeAudioBackend({ failLoad: ['whisper'] });
    await expect(backend.load('whisper', 'x')).rejects.toThrow();
    await expect(backend.load('tick', 'y')).resolves.toBeUndefined();
    backend.setLoadFailure('whisper', false);
    await expect(backend.load('whisper', 'x')).resolves.toBeUndefined();
  });

  it('records play options with defaults and tracks stop on handles', () => {
    const backend = new FakeAudioBackend();
    const handle = backend.play('heartbeat', { loop: true, pitchShift: -3 });
    expect(backend.playCalls[0]).toMatchObject({ soundId: 'heartbeat', loop: true, pitchShift: -3, volume: 1 });
    expect(backend.activeHandles).toHaveLength(1);
    handle.stop();
    handle.stop();
    expect(backend.stopCalls).toEqual([{ soundId: 'heartbeat' }]);
    expect(backend.activeHandles).toHaveLength(0);
  });

  it('is an AudioBackend', () => {
    expect(new FakeAudioBackend()).toBeInstanceOf(AudioBackend);
  });
});

describe('audio assets', () => {
  it('defines exactly eight sounds, each with an existing placeholder file', () => {
    expect(SOUND_IDS).toHaveLength(8);
    for (const id of SOUND_IDS) {
      expect(existsSync(resolve(process.cwd(), SOUND_URLS[id]))).toBe(true);
    }
  });
});
