// Orchestrates one Run: question sequencing, answer evaluation, lives and
// level completion/failure (Req 2.1-2.8, 2.11, 2.12, 3.5, 4.4, 5.7, 10.7).
import { LevelLoadError, MIN_QUESTIONS_PER_LEVEL, validateQuestion } from './level-data-loader.js';
import { MAX_ERRORS } from '../state/state-machine.js';

export { LevelLoadError };

export const RunStatus = Object.freeze({
  IN_PROGRESS: 'in-progress',
  LEVEL_COMPLETE: 'level-complete',
  LEVEL_FAILED: 'level-failed',
  GAME_OVER: 'game-over',
  JUMPSCARE: 'jumpscare',
  STATIC: 'static',
});

export class QuizEngine {
  /**
   * @param {{levelData: object, stateMachine: object,
   *   timerFactory: (duration:number)=>object, progressStore: object}} deps
   */
  constructor({ levelData, stateMachine, timerFactory, progressStore }) {
    this._levelData = levelData;
    this._stateMachine = stateMachine;
    this._timerFactory = timerFactory;
    this._progressStore = progressStore;
    /** Optional UI hooks: called with remaining seconds on each timer tick, and after a timer expiry resolves the Question. */
    this.onTimerTick = null;
    this.onTimerExpire = null;
    this._resetRunFields();
  }

  _resetRunFields() {
    this._level = null;
    this._questions = [];
    this._index = 0;
    this._answered = 0;
    this._locked = false;
    this._lastResult = null;
    this._timer = null;
    this._status = RunStatus.IN_PROGRESS;
    this._endStatus = null; // failure status held while jumpscare/static phases play
    this._active = false;
  }

  /**
   * Starts a Run for the given Level. Throws LevelLoadError, before touching the
   * StateMachine or ProgressStore, if the Level is missing or has too few valid Questions.
   */
  startRun(levelNumber) {
    let level;
    try {
      level = this._levelData.getLevel(levelNumber);
    } catch (err) {
      if (err instanceof LevelLoadError) throw err;
      throw new LevelLoadError(`Level ${levelNumber} cannot be loaded: ${err.message}`, { levelNumber });
    }
    if (!level || !Array.isArray(level.questions)) {
      throw new LevelLoadError(`Level ${levelNumber} cannot be loaded: not found`, { levelNumber });
    }
    const lessonLength = level.lessonLength;
    if (!Number.isInteger(lessonLength) || lessonLength < 1) {
      throw new LevelLoadError(`Level ${levelNumber} cannot be loaded: invalid lessonLength`, { levelNumber });
    }
    const valid = level.questions.filter((q) => validateQuestion(q).valid);
    const needed = Math.max(lessonLength, MIN_QUESTIONS_PER_LEVEL);
    if (valid.length < needed) {
      throw new LevelLoadError(
        `Level ${levelNumber} cannot be loaded: ${valid.length} valid Questions, ${needed} required`,
        { levelNumber }
      );
    }

    this._stopTimer();
    this._resetRunFields();
    this._level = level;
    this._levelNumber = levelNumber;
    this._questions = valid.slice(0, lessonLength);
    this._active = true;
    this._stateMachine.reset();
    this._startTimer();
  }

  get currentQuestion() {
    return this._active ? this._questions[this._index] ?? null : null;
  }

  /** answered / lessonLength, within [0, 1] */
  get progressFraction() {
    if (this._questions.length === 0) return 0;
    return Math.min(1, this._answered / this._questions.length);
  }

  get livesRemaining() {
    return MAX_ERRORS - this._stateMachine.errorCount;
  }

  get errorCount() {
    return this._stateMachine.errorCount;
  }

  get runStatus() {
    return this._status;
  }

  get timer() {
    return this._timer;
  }

  get isLocked() {
    return this._locked;
  }

  /**
   * Records the selected option index, evaluates it and locks the question.
   * @returns {{correct: boolean, accepted: boolean}} accepted is false when the
   *   input was ignored (locked question, invalid option, or non-playable status).
   */
  submitAnswer(optionId) {
    if (!this._canAcceptInput()) {
      return { correct: false, accepted: false };
    }
    if (this._locked) {
      return { correct: this._lastResult, accepted: false };
    }
    const question = this.currentQuestion;
    if (!Number.isInteger(optionId) || optionId < 0 || optionId >= question.options.length) {
      return { correct: false, accepted: false };
    }
    const correctIndex = Array.isArray(question.correctOptionIndex)
      ? question.correctOptionIndex[0]
      : question.correctOptionIndex;
    const correct = optionId === correctIndex;
    this._resolve(correct);
    return { correct, accepted: true };
  }

  /** Timer expiry counts as one incorrect answer (Req 4.4). */
  handleTimerExpired() {
    if (!this._canAcceptInput() || this._locked) return;
    this._resolve(false);
  }

  /** Moves to the next question, or completes the Run after the last one. */
  advance() {
    if (!this._active || this._status !== RunStatus.IN_PROGRESS || !this._locked) {
      return this._status;
    }
    if (this._index + 1 >= this._questions.length) {
      this._status = RunStatus.LEVEL_COMPLETE;
      this._active = false;
      this._stopTimer();
      this._progressStore.unlockLevel(this._levelNumber + 1);
      return this._status;
    }
    this._index += 1;
    this._locked = false;
    this._lastResult = null;
    this._startTimer();
    return this._status;
  }

  /** Starts the jumpscare phase after a failed Run; further input is ignored (Req 10.7). */
  beginJumpscare() {
    if (this._status === RunStatus.LEVEL_FAILED || this._status === RunStatus.GAME_OVER) {
      this._endStatus = this._status;
      this._status = RunStatus.JUMPSCARE;
    }
  }

  beginStaticTransition() {
    if (this._status === RunStatus.JUMPSCARE) this._status = RunStatus.STATIC;
  }

  /** Ends the failure sequence; the status returns to its failed value. */
  finishSequence() {
    if (this._status === RunStatus.JUMPSCARE || this._status === RunStatus.STATIC) {
      this._status = this._endStatus ?? RunStatus.GAME_OVER;
    }
  }

  _canAcceptInput() {
    return this._active && this._status === RunStatus.IN_PROGRESS;
  }

  _resolve(correct) {
    this._locked = true;
    this._lastResult = correct;
    this._answered += 1;
    this._stopTimer();
    if (correct) {
      this._stateMachine.registerCorrectAnswer();
      return;
    }
    this._stateMachine.registerIncorrectAnswer();
    if (this._stateMachine.errorCount >= MAX_ERRORS) {
      // Failing before the last Question fails the Level (Req 2.11); on the
      // last Question it is a plain Game_Over. Neither unlocks anything.
      this._status = this._index + 1 < this._questions.length
        ? RunStatus.LEVEL_FAILED
        : RunStatus.GAME_OVER;
      this._active = false;
    }
  }

  _startTimer() {
    this._stopTimer();
    this._timer = this._timerFactory(this._level.timerDuration);
    this._timer.start(
      (seconds) => { if (this.onTimerTick) this.onTimerTick(seconds); },
      () => {
        const wasLocked = this._locked;
        this.handleTimerExpired();
        if (!wasLocked && this._locked && this.onTimerExpire) this.onTimerExpire();
      }
    );
  }

  _stopTimer() {
    if (this._timer) this._timer.stop();
  }
}
