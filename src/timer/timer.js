// Per-question countdown with an injectable clock (Req 4.1, 4.2, 4.3, 4.7, 4.8).

const TICK_INTERVAL_MS = 100;

export class Timer {
  /**
   * @param {number} durationSeconds
   * @param {{now?: () => number, setInterval?: Function, clearInterval?: Function}} [clock]
   */
  constructor(durationSeconds, clock = {}) {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new RangeError('durationSeconds must be a positive finite number');
    }
    this._durationMs = durationSeconds * 1000;
    this._now = clock.now ?? (() => Date.now());
    this._setInterval = clock.setInterval ?? ((fn, ms) => globalThis.setInterval(fn, ms));
    this._clearInterval = clock.clearInterval ?? ((id) => globalThis.clearInterval(id));

    this._heldMs = this._durationMs; // remaining time while not running
    this._runStartedAt = 0;
    this._running = false;
    this._started = false;
    this._stopped = false;
    this._expired = false;
    this._handle = null;
    this._onTick = null;
    this._onExpire = null;
  }

  get _remainingMs() {
    if (!this._running) return this._heldMs;
    const elapsed = this._now() - this._runStartedAt;
    return Math.min(this._durationMs, Math.max(0, this._heldMs - elapsed));
  }

  /** Remaining seconds, whole number, rounded up; never below 0 */
  get remainingSeconds() {
    return Math.max(0, Math.ceil(this._remainingMs / 1000));
  }

  /** Fraction 0..1 of remaining time / duration */
  get remainingFraction() {
    return Math.min(1, Math.max(0, this._remainingMs / this._durationMs));
  }

  get isExpired() {
    return this._expired;
  }

  get isStopped() {
    return this._stopped;
  }

  start(onTick, onExpire) {
    this._clearHandle();
    this._onTick = typeof onTick === 'function' ? onTick : null;
    this._onExpire = typeof onExpire === 'function' ? onExpire : null;
    this._heldMs = this._durationMs;
    this._started = true;
    this._stopped = false;
    this._expired = false;
    this._run();
  }

  /** Stops the countdown and retains the current remaining value (Req 4.3). */
  stop() {
    if (!this._started || this._stopped) return;
    this._heldMs = this._remainingMs;
    this._running = false;
    this._stopped = true;
    this._clearHandle();
  }

  /** Pauses, holding the remaining value (Req 4.7). */
  pause() {
    if (!this._running) return;
    this._heldMs = this._remainingMs;
    this._running = false;
    this._clearHandle();
  }

  /** Resumes from the held value unless it is 0 or the timer is stopped (Req 4.7, 4.8). */
  resume() {
    if (!this._started || this._running || this._stopped || this._expired) return;
    if (this._heldMs <= 0) return;
    this._run();
  }

  _run() {
    this._runStartedAt = this._now();
    this._running = true;
    this._handle = this._setInterval(() => this._tick(), TICK_INTERVAL_MS);
  }

  _tick() {
    if (!this._running) return;
    const ms = this._remainingMs;
    if (ms <= 0) {
      this._heldMs = 0;
      this._running = false;
      this._expired = true;
      this._clearHandle();
      if (this._onTick) this._onTick(0);
      if (this._onExpire) this._onExpire();
      return;
    }
    if (this._onTick) this._onTick(this.remainingSeconds);
  }

  _clearHandle() {
    if (this._handle !== null) {
      this._clearInterval(this._handle);
      this._handle = null;
    }
  }
}
