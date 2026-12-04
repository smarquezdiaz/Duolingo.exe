import { SOUND_IDS, SOUND_URLS, WebAudioBackend } from './audio-backend.js';
import { CorruptionState } from '../state/state-machine.js';

/** Tempo of the heartbeat asset; playbackRate = bpm / this value. */
export const HEARTBEAT_BASE_BPM = 60;
export const DISTORTION_BPM = 90; // within 80-100 (Req 8.4)
export const LAST_LIFE_BPM = 120; // faster than Distortion (Req 9.3)
export const DISTORTION_VOLUME = 0.6;
export const LAST_LIFE_VOLUME = 1;
/** Downward pitch shift for good-feedback sounds in Distortion (Req 8.3), 2-4 semitones. */
export const GOOD_FEEDBACK_PITCH_SHIFT = -3;
export const CLIP_INTERVAL_MIN_MS = 8000;
export const CLIP_INTERVAL_MAX_MS = 15000;
const CLIP_SOUNDS = Object.freeze(['whisper', 'scream']);
const GOOD_FEEDBACK = Object.freeze(['correct', 'levelComplete']);
const MAX_TRACKED_ONE_SHOTS = 32;

/**
 * Plays, distorts and schedules sounds. All side-effect seams (backend, timers,
 * random, logger) are injectable so behavior is deterministic in tests.
 */
export class AudioManager {
  /**
   * @param {{
   *   backend?: import('./audio-backend.js').AudioBackend,
   *   scheduler?: {setTimeout: Function, clearTimeout: Function},
   *   random?: () => number,
   *   logger?: {error: Function},
   *   clipDurationsMs?: Record<string, number>,
   *   interactionTarget?: {addEventListener: Function, removeEventListener: Function},
   *   autoLoad?: boolean
   * }} [opts]
   */
  constructor(opts = {}) {
    this._backend = opts.backend ?? new WebAudioBackend();
    this._scheduler = opts.scheduler ?? {
      setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id) => globalThis.clearTimeout(id)
    };
    this._random = opts.random ?? Math.random;
    this._logger = opts.logger ?? console;
    this._clipDurations = { whisper: 3000, scream: 3000, ...(opts.clipDurationsMs ?? {}) };

    this._muted = false;
    this._unlocked = false;
    this._ready = false;
    this._failed = new Set();
    this._pending = [];
    this._oneShots = [];
    this._loops = new Set();
    this._goodFeedbackPitchShift = 0;

    this._clipTimer = null;
    this._clipEndTimer = null;
    this._clipHandle = null;
    this._clipActive = false;
    this._clipSchedulingOn = false;

    this._detachInteraction = null;
    if (opts.interactionTarget) this._listenForInteraction(opts.interactionTarget);

    /** Resolves once every sound has either loaded or been marked unplayable. */
    this.loaded = opts.autoLoad === false ? Promise.resolve() : this._loadAll();
    if (opts.autoLoad === false) this._markReady();
  }

  get isMuted() {
    return this._muted;
  }

  get isUnlocked() {
    return this._unlocked;
  }

  /** Sound ids that failed to load or play. */
  get unplayableSounds() {
    return [...this._failed];
  }

  /** Call on the first user click or key press; starts deferred audio. */
  unlock() {
    if (this._unlocked) return;
    this._unlocked = true;
    if (this._detachInteraction) this._detachInteraction();
    this._flush();
  }

  /** Plays a one-shot sound. While muted it is requested at volume 0. */
  play(soundId) {
    this._assertSound(soundId);
    if (this._failed.has(soundId)) return;
    if (!this._canPlay()) {
      this._pending.push(soundId);
      return;
    }
    this._playOneShot(soundId);
  }

  /**
   * Starts a looping sound.
   * @param {string} soundId
   * @param {{bpm?: number, volume?: number}} [opts]
   * @returns {{soundId: string}} handle for stopLoop()
   */
  playLoop(soundId, { bpm, volume = 1 } = {}) {
    this._assertSound(soundId);
    const entry = { soundId, bpm, volume, handle: null };
    this._loops.add(entry);
    this._startLoop(entry);
    return entry;
  }

  stopLoop(loop) {
    if (!loop || !this._loops.has(loop)) return;
    this._loops.delete(loop);
    this._stopHandle(loop.handle);
    loop.handle = null;
  }

  /** Stops every looping sound, the scheduled clips and any clip in progress. */
  stopAllLoops() {
    for (const entry of this._loops) {
      this._stopHandle(entry.handle);
      entry.handle = null;
    }
    this._loops.clear();
    this._stopClipScheduling();
  }

  /** Muting silences playing sounds and loops; unmuting resumes loops. */
  setMuted(muted) {
    const next = Boolean(muted);
    if (next === this._muted) return;
    this._muted = next;
    if (next) {
      for (const entry of this._loops) {
        this._stopHandle(entry.handle);
        entry.handle = null;
      }
      for (const handle of this._oneShots) this._stopHandle(handle);
      this._oneShots = [];
      this._stopHandle(this._clipHandle);
      this._clipHandle = null;
    } else {
      for (const entry of this._loops) this._startLoop(entry);
    }
  }

  /** Reacts to StateMachine notifications. */
  onStateChange(corruptionState) {
    switch (corruptionState) {
      case CorruptionState.CLEAN:
        this.stopAllLoops();
        this._goodFeedbackPitchShift = 0;
        break;
      case CorruptionState.CALM:
        this.stopAllLoops();
        this._goodFeedbackPitchShift = 0;
        this.play('incorrect');
        break;
      case CorruptionState.GLITCH:
        this.stopAllLoops();
        this._goodFeedbackPitchShift = 0;
        break;
      case CorruptionState.DISTORTION:
        this.stopAllLoops();
        this._goodFeedbackPitchShift = GOOD_FEEDBACK_PITCH_SHIFT;
        this.playLoop('heartbeat', { bpm: DISTORTION_BPM, volume: DISTORTION_VOLUME });
        break;
      case CorruptionState.LAST_LIFE:
        this.stopAllLoops();
        this._goodFeedbackPitchShift = GOOD_FEEDBACK_PITCH_SHIFT;
        this.playLoop('heartbeat', { bpm: LAST_LIFE_BPM, volume: LAST_LIFE_VOLUME });
        this._startClipScheduling();
        break;
      case CorruptionState.GAME_OVER:
        this.stopAllLoops();
        this._goodFeedbackPitchShift = 0;
        this.play('jumpscare');
        break;
      default:
        throw new RangeError(`Invalid Corruption_State: ${corruptionState}`);
    }
  }

  // ---- internals ----

  _assertSound(soundId) {
    if (!SOUND_IDS.includes(soundId)) throw new RangeError(`Unknown sound id: ${soundId}`);
  }

  _canPlay() {
    return this._ready && this._unlocked;
  }

  async _loadAll() {
    await Promise.all(SOUND_IDS.map(async (id) => {
      try {
        await this._backend.load(id, SOUND_URLS[id]);
      } catch {
        this._markFailed(id);
      }
    }));
    this._markReady();
  }

  _markReady() {
    this._ready = true;
    this._flush();
  }

  _markFailed(soundId) {
    if (this._failed.has(soundId)) return;
    this._failed.add(soundId);
    this._logger.error(`Audio_Manager: failed to load sound "${soundId}"`);
  }

  _flush() {
    if (!this._canPlay()) return;
    const queued = this._pending;
    this._pending = [];
    for (const id of queued) if (!this._failed.has(id)) this._playOneShot(id);
    for (const entry of this._loops) this._startLoop(entry);
  }

  _playOneShot(soundId) {
    const options = { volume: this._muted ? 0 : 1 };
    if (this._goodFeedbackPitchShift && GOOD_FEEDBACK.includes(soundId)) {
      options.pitchShift = this._goodFeedbackPitchShift;
    }
    const handle = this._safePlay(soundId, options);
    if (!handle) return;
    this._oneShots.push(handle);
    if (this._oneShots.length > MAX_TRACKED_ONE_SHOTS) this._oneShots.shift();
  }

  _startLoop(entry) {
    if (entry.handle || this._muted || !this._canPlay() || this._failed.has(entry.soundId)) return;
    const options = { loop: true, volume: entry.volume };
    if (entry.bpm) options.playbackRate = entry.bpm / HEARTBEAT_BASE_BPM;
    entry.handle = this._safePlay(entry.soundId, options);
  }

  _safePlay(soundId, options) {
    try {
      return this._backend.play(soundId, options);
    } catch {
      this._markFailed(soundId);
      return null;
    }
  }

  _stopHandle(handle) {
    if (!handle) return;
    try { handle.stop(); } catch { /* already stopped */ }
  }

  _startClipScheduling() {
    this._stopClipScheduling();
    this._clipSchedulingOn = true;
    this._scheduleNextClip();
  }

  _scheduleNextClip() {
    const delay = CLIP_INTERVAL_MIN_MS +
      this._random() * (CLIP_INTERVAL_MAX_MS - CLIP_INTERVAL_MIN_MS);
    this._clipTimer = this._scheduler.setTimeout(() => {
      this._clipTimer = null;
      if (!this._clipSchedulingOn) return;
      this._fireClip();
      this._scheduleNextClip();
    }, delay);
  }

  _fireClip() {
    if (this._clipActive || !this._canPlay()) return;
    const available = CLIP_SOUNDS.filter((id) => !this._failed.has(id));
    if (available.length === 0) return;
    const index = Math.min(available.length - 1, Math.floor(this._random() * available.length));
    const soundId = available[index];
    const handle = this._safePlay(soundId, { volume: this._muted ? 0 : 1 });
    if (!handle) return; // retry at the next interval (Req 9.7)
    this._clipHandle = handle;
    this._clipActive = true;
    this._clipEndTimer = this._scheduler.setTimeout(() => {
      this._clipEndTimer = null;
      this._clipActive = false;
      this._clipHandle = null;
    }, this._clipDurations[soundId] ?? 3000);
  }

  _stopClipScheduling() {
    this._clipSchedulingOn = false;
    if (this._clipTimer !== null) this._scheduler.clearTimeout(this._clipTimer);
    if (this._clipEndTimer !== null) this._scheduler.clearTimeout(this._clipEndTimer);
    this._clipTimer = null;
    this._clipEndTimer = null;
    this._stopHandle(this._clipHandle);
    this._clipHandle = null;
    this._clipActive = false;
  }

  _listenForInteraction(target) {
    const handler = () => this.unlock();
    const events = ['click', 'keydown'];
    for (const type of events) target.addEventListener(type, handler);
    this._detachInteraction = () => {
      for (const type of events) target.removeEventListener(type, handler);
      this._detachInteraction = null;
    };
  }
}
