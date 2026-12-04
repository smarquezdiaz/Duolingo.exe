// Run screen controller: renders the quiz for one Run and wires the engine,
// StateMachine, CorruptionRenderer, AudioManager and TextCorruptor together.
// All collaborators are injected so jsdom tests can drive it (Req 2.3-2.8, 2.11,
// 2.12, 4.2, 4.5-4.8, 5.2, 8.5, 8.6, 9.4, 9.6).
import { CorruptionState, MAX_ERRORS } from './state/state-machine.js';
import { RunStatus, LevelLoadError } from './quiz/quiz-engine.js';

export const WARNING_THRESHOLD_SECONDS = 5;

/** Deterministic 32-bit integer seed from a string (FNV-1a). */
export function seedFor(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h | 0;
}

/**
 * @param {{
 *   document: Document,
 *   root: HTMLElement,
 *   engine: import('./quiz/quiz-engine.js').QuizEngine,
 *   stateMachine: import('./state/state-machine.js').StateMachine,
 *   renderer?: import('./render/corruption-renderer.js').CorruptionRenderer,
 *   audioManager?: import('./audio/audio-manager.js').AudioManager,
 *   corruptText: (text: string, state: string, seed: number) => string,
 *   levelCount?: number,                  number of Levels, enables the "Next level" control
 *   onExit: () => void,                   return to the Menu
 *   onGameOver?: (info: object) => void   HOOK for task 14.3 (jumpscare sequence), see below
 * }} deps
 */
export function createRunScreen(deps) {
  const { document: doc, root, engine, stateMachine, renderer, audioManager, corruptText, onExit } = deps;
  const levelCount = deps.levelCount ?? Infinity;

  let screen = null;
  let parts = null; // cached DOM references
  let levelNumber = null;
  let selectedIndex = null;
  let feedback = null; // {correct, timedOut} for the current Question once answered
  let lastTickSecond = null;
  let ended = false;
  let visibilityAttached = false;

  // ---- wiring ----
  // Order matters: visuals and audio react to a state change before the labels re-render.
  if (renderer) stateMachine.subscribe((state) => renderer.applyState(state));
  if (audioManager) stateMachine.subscribe((state) => audioManager.onStateChange(state));
  stateMachine.subscribe(() => {
    if (screen) renderTexts();
    if (screen) renderLives();
  });

  engine.onTimerTick = (seconds) => onTick(seconds);
  engine.onTimerExpire = () => onTimerExpired();

  function el(tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** Corrupts display text for the current state; the original string is never changed. */
  function show(text, key) {
    const question = engine.currentQuestion;
    const seed = seedFor(levelNumber, question ? question.id : 'ui', displayState(), key);
    // Game_Over keeps the Last_Life look; the corruptor only accepts the five playable states.
    const state = displayState();
    return corruptText(text, state, seed);
  }

  const displayState = () => {
    const state = stateMachine.corruptionState;
    return state === CorruptionState.GAME_OVER ? CorruptionState.LAST_LIFE : state;
  };
  const isLastLife = () => displayState() === CorruptionState.LAST_LIFE;
  const isTense = () =>
    stateMachine.corruptionState === CorruptionState.DISTORTION || isLastLife();

  // ---- lifecycle ----
  /** Starts a Run. Throws LevelLoadError (before any screen change) if the Level cannot load. */
  function start(number) {
    engine.startRun(number); // may throw LevelLoadError
    levelNumber = number;
    ended = false;
    teardownScreen();
    buildScreen();
    attachVisibility();
    renderQuestion();
  }

  function buildScreen() {
    screen = el('section', 'screen card run');
    screen.id = 'run-screen';
    const header = el('div', 'run__header');
    const heading = el('h2', 'run__level');
    const lives = el('div', 'lives');
    lives.id = 'lives';
    lives.setAttribute('role', 'img');
    const progress = el('div', 'progress');
    progress.id = 'progress';
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', 'Level progress');
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', '100');
    const progressFill = el('div', 'progress__fill');
    progress.append(progressFill);
    header.append(progress, lives);

    const timer = el('div', 'timer');
    timer.id = 'timer';
    timer.setAttribute('role', 'timer');
    const timerText = el('span', 'timer__text');
    const bar = el('div', 'timer__bar');
    const fill = el('div', 'timer__fill');
    bar.append(fill);
    timer.append(timerText, bar);

    const character = el('div', 'character');
    character.setAttribute('aria-hidden', 'true');
    const prompt = el('p', 'question__prompt');
    prompt.id = 'question-prompt';
    const options = el('div', 'question__options');
    options.id = 'question-options';
    const feedbackBox = el('div', 'run__feedback');
    feedbackBox.id = 'feedback-area';
    // Persistent live region: feedback inserted into it is announced politely.
    feedbackBox.setAttribute('role', 'status');
    const actions = el('div', 'run__actions');
    const confirm = el('button', 'ledge-button', '');
    confirm.type = 'button';
    confirm.id = 'confirm-button';
    confirm.addEventListener('click', onConfirm);
    const cont = el('button', 'ledge-button', '');
    cont.type = 'button';
    cont.id = 'continue-button-run';
    cont.addEventListener('click', onContinue);
    actions.append(confirm, cont);

    screen.append(heading, header, timer, character, prompt, options, feedbackBox, actions);
    root.append(screen);
    parts = { heading, lives, progress, progressFill, timer, timerText, fill, prompt, options, feedbackBox, confirm, cont };
    const state = stateMachine.corruptionState;
    if (renderer) renderer.applyState(state); // restyle new character/timer elements
    timer.classList.toggle('timer--tense', isTense());
  }

  function teardownScreen() {
    if (screen) screen.remove();
    screen = null;
    parts = null;
  }

  // ---- rendering ----
  function renderQuestion() {
    selectedIndex = null;
    feedback = null;
    lastTickSecond = null;
    parts.feedbackBox.replaceChildren();
    renderTexts();
    renderLives();
    renderProgress();
    updateTimer();
  }

  /** (Re)renders every piece of corruptible text for the current state. */
  function renderTexts() {
    if (!parts) return;
    const question = engine.currentQuestion ?? lastQuestion;
    if (!question) return;
    lastQuestion = question;
    const lastLife = isLastLife();
    // Distortion corrupts only the prompt; Last_Life corrupts prompt, options and labels.
    parts.heading.textContent = lastLife ? show(`Level ${levelNumber}`, 'heading') : `Level ${levelNumber}`;
    parts.prompt.textContent = show(question.prompt, 'prompt');
    const answered = feedback !== null;
    parts.options.replaceChildren();
    question.options.forEach((text, index) => {
      const b = el('button', 'answer-option', lastLife ? show(text, `option-${index}`) : text);
      b.type = 'button';
      b.dataset.index = String(index);
      b.disabled = answered || ended;
      b.setAttribute('aria-pressed', String(index === selectedIndex));
      b.classList.toggle('answer-option--selected', index === selectedIndex && !answered);
      if (answered) markResult(b, index, question);
      b.addEventListener('click', () => onSelect(index));
      parts.options.append(b);
    });
    const label = (text, key) => (lastLife ? show(text, key) : text);
    parts.confirm.textContent = label('Check', 'confirm');
    parts.cont.textContent = label('Continue', 'continue');
    parts.confirm.hidden = answered;
    parts.cont.hidden = !answered || ended;
    parts.confirm.disabled = selectedIndex === null || answered || ended;
    if (answered) renderFeedback();
    parts.timer.setAttribute('aria-label', label('Time remaining', 'timer-label'));
  }

  let lastQuestion = null;

  /** Marks the correct option green and a wrong chosen option red (by index only). */
  function markResult(button, index, question) {
    if (index === question.correctOptionIndex) button.classList.add('answer-option--correct');
    else if (index === selectedIndex) button.classList.add('answer-option--incorrect');
  }

  function renderLives() {
    if (!parts) return;
    const remaining = MAX_ERRORS - stateMachine.errorCount;
    parts.lives.replaceChildren();
    for (let i = 0; i < MAX_ERRORS; i += 1) {
      const heart = el('span', 'lives__heart', '\u2665');
      if (i >= remaining) heart.classList.add('lives__heart--lost');
      parts.lives.append(heart);
    }
    parts.lives.dataset.lives = String(remaining);
    parts.lives.setAttribute('aria-label', `${remaining} of ${MAX_ERRORS} lives`);
  }

  function renderProgress() {
    if (!parts) return;
    const pct = Math.round(engine.progressFraction * 100);
    parts.progressFill.style.width = `${pct}%`;
    parts.progress.setAttribute('aria-valuenow', String(pct));
  }

  function renderFeedback() {
    const question = lastQuestion;
    const { correct, timedOut } = feedback;
    const box = el('div', `feedback ${correct ? 'feedback--correct' : 'feedback--incorrect'}`);
    let text = correct ? 'Correct!' : timedOut ? "Time's up!" : 'Incorrect.';
    if (!correct) {
      const answerText = question.options[question.correctOptionIndex];
      text += ` Correct answer: ${isLastLife() ? show(answerText, 'feedback-answer') : answerText}`;
    }
    box.textContent = isLastLife() ? show(text, 'feedback') : text;
    parts.feedbackBox.replaceChildren(box);
    if (renderer) renderer.refreshLayout(); // re-apply the Glitch layout to the new feedback
  }

  // ---- timer ----
  function updateTimer() {
    if (!parts) return;
    const timer = engine.timer;
    if (!timer) return;
    const seconds = timer.remainingSeconds;
    parts.timerText.textContent = `${seconds}s`;
    parts.fill.style.width = `${Math.round(timer.remainingFraction * 100)}%`;
    parts.timer.classList.toggle('timer--warning', seconds > 0 && seconds <= WARNING_THRESHOLD_SECONDS);
    parts.timer.classList.toggle('timer--tense', isTense());
  }

  function onTick(seconds) {
    if (!parts || feedback !== null) return;
    updateTimer();
    // One tick sound per second from 5 down to 1.
    if (audioManager && seconds >= 1 && seconds <= WARNING_THRESHOLD_SECONDS && seconds !== lastTickSecond) {
      lastTickSecond = seconds;
      audioManager.play('tick');
    }
  }

  function onTimerExpired() {
    if (!parts) return;
    updateTimer();
    afterAnswer({ correct: false, timedOut: true });
  }

  function attachVisibility() {
    if (visibilityAttached) return;
    doc.addEventListener('visibilitychange', onVisibility);
    visibilityAttached = true;
  }

  function detachVisibility() {
    doc.removeEventListener('visibilitychange', onVisibility);
    visibilityAttached = false;
  }

  /** Pauses the Timer when the tab is hidden; resumes on focus (Timer ignores resume at 0 or when stopped). */
  function onVisibility() {
    const timer = engine.timer;
    if (!timer || feedback !== null || ended) return;
    if (doc.visibilityState === 'hidden') timer.pause();
    else timer.resume();
  }

  // ---- interaction ----
  function onSelect(index) {
    if (feedback !== null || ended) return;
    selectedIndex = index;
    renderTexts();
    // renderTexts rebuilds the options, so restore keyboard focus on the chosen one.
    const chosen = parts.options.querySelector(`[data-index="${index}"]`);
    if (chosen) chosen.focus();
  }

  function onConfirm() {
    if (selectedIndex === null || feedback !== null || ended) return;
    // Evaluated by option index against the original question data, never by displayed text.
    const result = engine.submitAnswer(selectedIndex);
    if (!result.accepted) return;
    updateTimer();
    afterAnswer({ correct: result.correct, timedOut: false });
  }

  function afterAnswer({ correct, timedOut }) {
    feedback = { correct, timedOut };
    if (audioManager) {
      if (correct) audioManager.play('correct');
      // The Calm state change already plays the standard error sound once.
      else if (stateMachine.corruptionState !== CorruptionState.CALM &&
               stateMachine.corruptionState !== CorruptionState.GAME_OVER) audioManager.play('incorrect');
    }
    renderProgress();
    const status = engine.runStatus;
    if (status === RunStatus.LEVEL_FAILED || status === RunStatus.GAME_OVER) {
      ended = true;
      if (parts) parts.cont.hidden = true;
    }
    renderTexts();
    // The Check button is now hidden; move focus to Continue so keyboard users keep their place.
    if (!ended && parts && !parts.cont.hidden) parts.cont.focus();
    if (ended) triggerGameOver(status);
  }

  /**
   * HOOK (task 14.3): called when the Error_Counter reaches 5. The jumpscare, static
   * transition and return to the Menu are NOT implemented here. When no `onGameOver`
   * is injected, the plain level-failed screen is shown instead.
   */
  function triggerGameOver(status) {
    if (deps.onGameOver) {
      deps.onGameOver({ levelNumber, status, showLevelFailed, exit });
    } else {
      showLevelFailed();
    }
  }

  function onContinue() {
    if (feedback === null || ended) return;
    const status = engine.advance();
    if (status === RunStatus.LEVEL_COMPLETE) {
      showLevelComplete();
      return;
    }
    renderQuestion();
    // The Continue button is now hidden; focus the first option of the new Question.
    const first = parts && parts.options.querySelector('button');
    if (first) first.focus();
  }

  // ---- end screens ----
  function endScreen(id, title, text) {
    stopRunEffects();
    teardownScreen();
    screen = el('section', 'screen card run-end');
    screen.id = id;
    screen.append(el('h1', 'run-end__title', title), el('p', 'run-end__text', text));
    root.append(screen);
    return screen;
  }

  function addButton(container, label, id, onClick, secondary = false) {
    const b = el('button', secondary ? 'ledge-button ledge-button--secondary' : 'ledge-button', label);
    b.type = 'button';
    b.id = id;
    b.addEventListener('click', onClick);
    container.append(b);
    return b;
  }

  function showLevelComplete() {
    // Reset visuals/audio to Clean for the celebration (the Run is over).
    stateMachine.reset();
    if (audioManager) audioManager.play('levelComplete');
    const s = endScreen('level-complete', 'Level complete!', `You finished Level ${levelNumber}.`);
    if (levelNumber + 1 <= levelCount) {
      addButton(s, 'Next level', 'next-level-button', () => {
        try {
          start(levelNumber + 1);
        } catch (err) {
          if (!(err instanceof LevelLoadError)) throw err;
          console.error(err);
          showLoadError(err.message);
        }
      });
    }
    addButton(s, 'Back to menu', 'menu-button', exit, true);
  }

  function showLevelFailed() {
    const failed = levelNumber;
    stateMachine.reset();
    const s = endScreen('level-failed', 'Level failed', `Level ${failed} ended with no lives left.`);
    addButton(s, 'Try again', 'retry-button', () => {
      try {
        start(failed);
      } catch (err) {
        if (!(err instanceof LevelLoadError)) throw err;
        console.error(err);
        showLoadError(err.message);
      }
    });
    addButton(s, 'Back to menu', 'menu-button', exit, true);
  }

  function showLoadError(message) {
    const s = endScreen('level-load-error', 'Level unavailable', message);
    s.querySelector('.run-end__text').setAttribute('role', 'alert');
    addButton(s, 'Back to menu', 'menu-button', exit, true);
  }

  function stopRunEffects() {
    detachVisibility();
    if (engine.timer) engine.timer.stop();
  }

  /** Leaves the Run and returns to the Menu. */
  function exit() {
    stopRunEffects();
    teardownScreen();
    stateMachine.reset(); // back to Clean: stops loops and restores the Clean visuals
    onExit();
  }

  function destroy() {
    stopRunEffects();
    teardownScreen();
    engine.onTimerTick = null;
    engine.onTimerExpire = null;
  }

  return { start, exit, destroy, showLevelComplete, showLevelFailed, showLoadError };
}
