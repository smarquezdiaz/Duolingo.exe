/**
 * Audio backends. AudioBackend is the minimal seam used by AudioManager.
 * The production implementation uses the Web Audio API and falls back to
 * HTMLAudioElement. FakeAudioBackend is an in-memory test double.
 */

/** @typedef {'correct'|'incorrect'|'tick'|'levelComplete'|'heartbeat'|'whisper'|'scream'|'jumpscare'} SoundId */

export const SOUND_IDS = Object.freeze([
  'correct',
  'incorrect',
  'tick',
  'levelComplete',
  'heartbeat',
  'whisper',
  'scream',
  'jumpscare'
]);

export const SOUND_URLS = Object.freeze({
  correct: 'assets/audio/correct.wav',
  incorrect: 'assets/audio/incorrect.wav',
  tick: 'assets/audio/tick.wav',
  levelComplete: 'assets/audio/levelComplete.wav',
  heartbeat: 'assets/audio/heartbeat.wav',
  whisper: 'assets/audio/whisper.wav',
  scream: 'assets/audio/scream.wav',
  jumpscare: 'assets/audio/jumpscare.wav'
});

export class AudioBackend {
  /**
   * Loads a sound. Rejects if the asset cannot be loaded.
   * @param {string} soundId
   * @param {string} url
   * @returns {Promise<void>}
   */
  // eslint-disable-next-line no-unused-vars
  async load(soundId, url) {
    throw new Error('AudioBackend.load not implemented');
  }

  /**
   * Starts playback of a loaded sound.
   * @param {string} soundId
   * @param {{loop?: boolean, pitchShift?: number, volume?: number, playbackRate?: number}} [options]
   *   pitchShift is in semitones (negative lowers the pitch).
   * @returns {{stop: () => void}}
   */
  // eslint-disable-next-line no-unused-vars
  play(soundId, options = {}) {
    throw new Error('AudioBackend.play not implemented');
  }
}

/** Real backend: Web Audio API when available, otherwise HTMLAudioElement. */
export class WebAudioBackend extends AudioBackend {
  constructor() {
    super();
    this._ctx = null;
    this._buffers = new Map();
    this._elements = new Map();
  }

  _context() {
    if (this._ctx) return this._ctx;
    const Ctor = typeof globalThis !== 'undefined' &&
      (globalThis.AudioContext || globalThis.webkitAudioContext);
    if (Ctor) this._ctx = new Ctor();
    return this._ctx;
  }

  async load(soundId, url) {
    const ctx = this._context();
    if (ctx && typeof fetch === 'function') {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Failed to load ${url}: ${response.status}`);
      const data = await response.arrayBuffer();
      const buffer = await ctx.decodeAudioData(data);
      this._buffers.set(soundId, buffer);
      return;
    }
    if (typeof Audio === 'undefined') throw new Error('No audio support available');
    await new Promise((resolve, reject) => {
      const el = new Audio();
      el.preload = 'auto';
      el.addEventListener('canplaythrough', () => resolve(), { once: true });
      el.addEventListener('error', () => reject(new Error(`Failed to load ${url}`)), { once: true });
      el.src = url;
      this._elements.set(soundId, el);
    });
  }

  play(soundId, { loop = false, pitchShift = 0, volume = 1, playbackRate } = {}) {
    const rate = playbackRate ?? Math.pow(2, pitchShift / 12);
    const ctx = this._ctx;
    const buffer = this._buffers.get(soundId);
    if (ctx && buffer) {
      if (ctx.state === 'suspended') {
        // Throws away the promise: a blocked context is resumed by the caller on user interaction.
        ctx.resume().catch(() => {});
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = loop;
      source.playbackRate.value = rate;
      gain.gain.value = volume;
      source.connect(gain).connect(ctx.destination);
      source.start();
      return {
        stop: () => {
          try { source.stop(); } catch { /* already stopped */ }
        }
      };
    }
    const template = this._elements.get(soundId);
    if (!template) throw new Error(`Sound not loaded: ${soundId}`);
    const el = template.cloneNode(true);
    el.loop = loop;
    el.volume = Math.max(0, Math.min(1, volume));
    el.playbackRate = rate;
    const result = el.play();
    if (result && typeof result.catch === 'function') result.catch(() => {});
    return {
      stop: () => {
        el.pause();
        el.currentTime = 0;
      }
    };
  }
}

/** In-memory test double recording calls without producing audible output. */
export class FakeAudioBackend extends AudioBackend {
  /** @param {{failLoad?: Iterable<string>}} [opts] sound ids whose load() rejects */
  constructor({ failLoad = [] } = {}) {
    super();
    this.failLoadIds = new Set(failLoad);
    this.loadCalls = [];
    this.playCalls = [];
    this.stopCalls = [];
    /** Ids loaded successfully. */
    this.loaded = new Set();
    /** Handles returned by play() that have not been stopped. */
    this.activeHandles = [];
  }

  /** Configure a sound id to fail (or stop failing) on load. */
  setLoadFailure(soundId, fails = true) {
    if (fails) this.failLoadIds.add(soundId);
    else this.failLoadIds.delete(soundId);
  }

  async load(soundId, url) {
    this.loadCalls.push({ soundId, url });
    if (this.failLoadIds.has(soundId)) {
      throw new Error(`Fake load failure: ${soundId}`);
    }
    this.loaded.add(soundId);
  }

  play(soundId, { loop = false, pitchShift = 0, volume = 1, ...rest } = {}) {
    const call = { soundId, loop, pitchShift, volume, ...rest };
    this.playCalls.push(call);
    const handle = {
      stopped: false,
      stop: () => {
        if (handle.stopped) return;
        handle.stopped = true;
        this.stopCalls.push({ soundId });
        this.activeHandles = this.activeHandles.filter((h) => h !== handle);
      }
    };
    handle.soundId = soundId;
    this.activeHandles.push(handle);
    return handle;
  }

  /** Clears recorded calls (keeps failure configuration). */
  reset() {
    this.loadCalls = [];
    this.playCalls = [];
    this.stopCalls = [];
    this.loaded.clear();
    this.activeHandles = [];
  }
}
