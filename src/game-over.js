// Game_Over sequence: Kiro ghost jumpscare, FNAF-style static, then back to the Menu
// (Req 1.9, 5.7, 10.1-10.8). All collaborators are injected so tests can drive it.

function attempt(step) {
  try {
    step();
  } catch (err) {
    console.error(err);
  }
}

/** Runs a step; a failure (e.g. a sound or effect error) never stops the sequence. */
async function safely(step) {
  try {
    await step();
  } catch (err) {
    console.error(err);
  }
}

/**
 * @param {{
 *   engine: import('./quiz/quiz-engine.js').QuizEngine,
 *   renderer?: import('./render/corruption-renderer.js').CorruptionRenderer,
 *   audioManager?: import('./audio/audio-manager.js').AudioManager,
 *   onExit: () => void   returns to the Menu (resets to Clean)
 * }} deps
 * @returns {Promise<void>} resolves after the Menu has been requested
 */
export async function runGameOverSequence({ engine, renderer, audioManager, onExit }) {
  // Stop the Timer and block input (Req 10.1, 10.7).
  // These first steps are synchronous so the jumpscare starts immediately (Req 10.2).
  attempt(() => engine.timer && engine.timer.stop());
  engine.beginJumpscare();
  // The AudioManager already stopped the loops and played the jumpscare sound on the
  // Game_Over state change; stopping the loops again is harmless and covers a failed sound.
  attempt(() => audioManager && audioManager.stopAllLoops && audioManager.stopAllLoops());

  if (renderer) await safely(() => renderer.playJumpscare());
  engine.beginStaticTransition();
  if (renderer) await safely(() => renderer.playStaticTransition());

  engine.finishSequence();
  onExit(); // saved progress is untouched: nothing in this sequence writes to it
}
