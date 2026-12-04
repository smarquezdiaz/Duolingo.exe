# Implementation Plan: doulingo.exe

## Overview

The implementation language is JavaScript (ES modules, no build step), as set by the design. The plan builds a playable vertical slice in this order: project and Kiro setup, Figma token step with fallback, pure-logic modules with tests, audio and rendering, UI wiring with the jumpscare, then the README. Each iteration adds its own tests, as required by the testing-policy steering file.

Open item: Requirement 9.4 (Last_Life corrupts 20%-40% of characters) conflicts with Requirement 11.5 (40%-70%). The design and these tasks use the 40%-70% bound from Requirement 11.5. Requirement 9.4 is still applied for non-Latin substitution and exact length preservation. This needs confirmation during requirements review.

Conventions:
- Each property-based test lives in its own file `tests/property/pNN-<name>.test.js` (NN is the design property number), uses fast-check with at least 100 runs, and carries the comment `// Feature: corrupted-quiz-game, Property N: <title>`.
- All code, comments, docs and UI text are in English. Quiz content teaches Spanish: English instructions plus Spanish target-language content (see task 17).

## Tasks

- [x] 1. Project setup and Kiro configuration
  - [x] 1.1 Create project skeleton and test tooling
    - Create `package.json` with `npm start` (static file server, no server-side logic) and `npm test` (Vitest `--run`, non-zero exit on failure, per-test names and totals)
    - Add dev dependencies `vitest`, `fast-check`, `jsdom`
    - Create the folder structure from the design (`src/state`, `src/text`, `src/timer`, `src/quiz`, `src/progress`, `src/render`, `src/audio`, `src/data`, `src/tokens`, `scripts`, `assets`, `tests`, `tests/property`)
    - _Requirements: 16.7, 17.1, 17.2, 17.3_

  - [x] 1.2 Write Kiro steering files in `.kiro/steering/`
    - `costume-contest.md`: Kiroween Costume Contest, four judged aspects (visual transformation, character progression, atmosphere, theatrical finale)
    - `english-only.md`: 100% English for code, comments, docs, UI text and questions
    - `corruption-states.md`: one entry per error count 1 to 5 with trigger and observable effect, Timer tension rules, question disorder rules (record the 40%-70% Last_Life decision)
    - `testing-policy.md`: add tests for each new behavior and error state before marking an iteration complete
    - `figma-tokens.md`: Figma URL `https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween`, tokens only through the Figma MCP, fallback behavior
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 13.6_

  - [x] 1.3 Create agent hooks in `.kiro/hooks/`
    - `generate-tests-on-save.json`: on save of a corruption-state or quiz source file, prompt the agent to generate or update tests
    - `review-spec-steering-on-save.json`: on save of a spec or steering file, prompt a review for English-only, Costume Contest alignment, and Corruption_State alignment
    - Output lists up to 20 triggering paths and the count of the remainder; hooks never modify the saved file
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6_

- [x] 2. Figma design tokens with fallback
  - [x] 2.1 Implement token generation and fallback
    - Create `scripts/generate-tokens.js`: fetch colors, typography, spacing and radii via the Figma MCP with a 30 s timeout and write `src/tokens/design-tokens.json`
    - On MCP unavailable, timeout or error, leave any existing token file untouched and exit without a player-facing error
    - Create `src/tokens/design-tokens.fallback.json` (bright saturated colors, rounded sans-serif) with character and per-state styles
    - Add a runtime token loader that uses `design-tokens.json` if it parses, otherwise the fallback
    - _Requirements: 13.1, 13.2, 13.6_

  - [x] 2.2 Write unit tests for token loading and fallback
    - Test the loader falls back when the main file is missing or malformed
    - Test the timeout path leaves an existing token file unchanged
    - _Requirements: 13.6_

- [x] 3. StateMachine
  - [x] 3.1 Implement `src/state/state-machine.js`
    - `CorruptionState` enum, `StateMachine` with `errorCount`, `corruptionState`, `subscribe`, `registerIncorrectAnswer` (clamped at 5, silent no-op at cap), `registerCorrectAnswer` (no-op), `reset` (always notifies)
    - Reject or clamp out-of-range counts (-1, 6) without changing state
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8_

  - [x] 3.2 Write property test for Error_Counter to Corruption_State mapping
    - **Property 1: Error_Counter to Corruption_State mapping**
    - **Validates: Requirements 5.1**

  - [x] 3.3 Write property test for Error_Counter bounds
    - **Property 2: Error_Counter stays within bounds**
    - **Validates: Requirements 5.3**

  - [x] 3.4 Write property test for increment at maximum
    - **Property 3: Incrementing at the maximum is a no-op**
    - **Validates: Requirements 5.4**

  - [x] 3.5 Write property test for correct answers
    - **Property 4: Correct answers never change state**
    - **Validates: Requirements 5.8**

  - [x] 3.6 Write property test for reset
    - **Property 5: Reset always returns to Clean**
    - **Validates: Requirements 5.6, 3.5**

  - [x] 3.7 Write property test for listener consistency
    - **Property 6: State notifications are consistent across listeners**
    - **Validates: Requirements 5.2**

  - [x] 3.8 Write unit tests for StateMachine
    - One test per Error_Counter value 0 to 5, out-of-range -1 and 6, subscribe/unsubscribe, notification payload
    - _Requirements: 16.1_

- [x] 4. TextCorruptor
  - [x] 4.1 Implement `src/text/text-corruptor.js`
    - `corruptText(text, state, seed)` with a seeded PRNG (mulberry32), `TextCorruptionError`
    - Identity for Clean, Calm, Glitch; at most 40% corrupted for Distortion; 40%-70% non-Latin substitution with exact length for Last_Life (Requirement 11.5 bound); empty string returns empty; length delta at most 20% plus 2; never mutates input
    - Throw `TextCorruptionError` on invalid state or null text
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.9, 9.4_

  - [x] 4.2 Write property test for determinism
    - **Property 24: Text corruption is deterministic**
    - **Validates: Requirements 11.2, 11.6**

  - [x] 4.3 Write property test for unchanged states
    - **Property 25: Clean, Calm and Glitch leave text unchanged**
    - **Validates: Requirements 11.3, 7.4**

  - [x] 4.4 Write property test for Distortion bound
    - **Property 26: Distortion corrupts at most 40% of characters**
    - **Validates: Requirements 11.4, 8.5**

  - [x] 4.5 Write property test for Last_Life ratio
    - **Property 27: Last_Life corrupts between 40% and 70% of characters**
    - **Validates: Requirements 11.5**

  - [x] 4.6 Write property test for Last_Life length
    - **Property 28: Last_Life preserves text length exactly**
    - **Validates: Requirements 9.4**

  - [x] 4.7 Write property test for empty input
    - **Property 29: Empty input always yields empty output**
    - **Validates: Requirements 11.7**

  - [x] 4.8 Write property test for length bound
    - **Property 30: Output length is bounded for every state**
    - **Validates: Requirements 11.8**

  - [x] 4.9 Write property test for invalid input
    - **Property 31: Invalid inputs are rejected**
    - **Validates: Requirements 11.9**

  - [x] 4.10 Write unit tests for TextCorruptor
    - Determinism, per-state ratio bounds, empty string, 1-character input, maximum supported length input
    - _Requirements: 16.2_

- [x] 5. Timer
  - [x] 5.1 Implement `src/timer/timer.js`
    - `Timer` with injectable clock, `remainingSeconds` (ceil, never below 0), `remainingFraction`, `start`, `stop`, `pause`, `resume`, `isExpired`, `isStopped`
    - `resume` is a no-op when held value is 0 or the timer is stopped
    - _Requirements: 4.1, 4.2, 4.3, 4.7, 4.8_

  - [x] 5.2 Write property test for countdown
    - **Property 20: Timer counts down and clamps at zero**
    - **Validates: Requirements 4.1**

  - [x] 5.3 Write property test for display formulas
    - **Property 21: Timer display formulas are consistent**
    - **Validates: Requirements 4.2**

  - [x] 5.4 Write property test for stop
    - **Property 22: Stopping the timer freezes its value**
    - **Validates: Requirements 4.3**

  - [x] 5.5 Write property test for pause and resume
    - **Property 23: Pause/resume preserves held value and honors resume guards**
    - **Validates: Requirements 4.7, 4.8**

- [x] 6. ProgressStore
  - [x] 6.1 Implement `src/progress/progress-store.js`
    - Injectable `Storage`, key `corrupted-quiz-game:progress`, `getHighestUnlockedLevel` (1 on missing or unreadable data, sets `isUnavailable`), `unlockLevel` (monotonic), `reset`
    - Keep the in-memory value when writes throw
    - _Requirements: 1.2, 1.3, 1.7, 1.8, 2.7_

  - [x] 6.2 Write property test for monotonic unlock
    - **Property 32: ProgressStore unlock is monotonic and persists**
    - **Validates: Requirements 16.5**

  - [x] 6.3 Write property test for restart
    - **Property 33: Restart resets progress to Level 1**
    - **Validates: Requirements 1.7, 16.5**

  - [x] 6.4 Write unit tests for ProgressStore
    - Unlock persists after reload, continue resumes the last saved Level, restart clears progress, unreadable storage falls back to Level 1
    - _Requirements: 16.5, 1.8_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Level data and loader
  - [x] 8.1 Create `src/data/levels.json`
    - 3 to 10 Levels numbered from 1, strictly increasing difficulty, non-increasing `timerDuration` (10-120 s), `lessonLength` default 10, at least 5 English Questions per Level within its difficulty range
    - _Requirements: 2.9, 3.1, 3.2, 3.3, 3.4, 3.6, 17.4_

  - [x] 8.2 Implement `src/quiz/level-data-loader.js`
    - `LevelDataLoader` with `load`, `getLevel`, `validateQuestion`; filter malformed Questions with a console error naming Level, Question and rule
    - Level-array validation for difficulty and timer monotonicity, required fields and positive-integer `lessonLength`; throw `LevelLoadError` when valid Questions are fewer than `lessonLength` or fewer than 5
    - _Requirements: 2.9, 2.10, 2.12, 3.2, 3.3, 3.7, 17.5_

  - [x] 8.3 Write property test for malformed questions
    - **Property 14: Malformed questions are rejected and excluded**
    - **Validates: Requirements 2.10**

  - [x] 8.4 Write property test for difficulty progression
    - **Property 18: Level difficulty strictly increases**
    - **Validates: Requirements 3.2**

  - [x] 8.5 Write property test for timer progression
    - **Property 19: Level Timer_Duration is non-increasing**
    - **Validates: Requirements 3.3**

  - [x] 8.6 Write unit tests for shipped level data and loader errors
    - Validate `levels.json` structure (count, numbering, monotonicity, question counts); missing file, missing field, invalid `lessonLength`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 17.5_

- [x] 9. QuizEngine
  - [x] 9.1 Implement `src/quiz/quiz-engine.js`
    - `startRun` (resets StateMachine, starts Timer, throws `LevelLoadError` without touching ProgressStore), `currentQuestion`, `progressFraction`, `livesRemaining`, `submitAnswer` (locks the question), `handleTimerExpired`, `advance`, `runStatus`
    - Ignore input while status is jumpscare or static transition; on level complete unlock the next Level; on 5 errors set level-failed or game-over without unlocking
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.11, 2.12, 3.5, 4.4, 5.7, 10.7_

  - [x] 9.2 Write property test for incorrect answers
    - **Property 7: Incorrect answers increment the Error_Counter by exactly one (until the cap)**
    - **Validates: Requirements 2.6, 4.4**

  - [x] 9.3 Write property test for correct answers
    - **Property 8: Correct answers never change the Error_Counter**
    - **Validates: Requirements 2.6, 5.8**

  - [x] 9.4 Write property test for lives indicator
    - **Property 9: Lives indicator mirrors Error_Counter**
    - **Validates: Requirements 2.8, 9.6**

  - [x] 9.5 Write property test for question order
    - **Property 10: Question order is preserved**
    - **Validates: Requirements 2.1**

  - [x] 9.6 Write property test for lesson length
    - **Property 11: Exactly Lesson_Length questions are presented**
    - **Validates: Requirements 2.2**

  - [x] 9.7 Write property test for progress fraction
    - **Property 12: Progress fraction is answered-over-lessonLength**
    - **Validates: Requirements 2.3**

  - [x] 9.8 Write property test for answer locking
    - **Property 13: Answer submission locks the question**
    - **Validates: Requirements 2.4**

  - [x] 9.9 Write property test for level failure
    - **Property 15: Reaching 5 errors before the last question fails the level without unlocking**
    - **Validates: Requirements 2.11**

  - [x] 9.10 Write property test for level completion
    - **Property 16: Completing a level with 0-4 errors unlocks the next level**
    - **Validates: Requirements 2.7**

  - [x] 9.11 Write property test for insufficient questions
    - **Property 17: Levels with insufficient valid questions never start**
    - **Validates: Requirements 2.12, 3.4, 3.7**

  - [x] 9.12 Write unit tests for QuizEngine
    - (a) correct answer leaves the counter unchanged, (b) incorrect answer adds exactly 1, (c) timer expiry adds exactly 1, (d) last Question with counter below 5 completes the Level, (e) Question with missing prompt, fewer than 2 options or no correct answer is rejected and not presented
    - _Requirements: 16.3_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. AudioManager
  - [x] 11.1 Implement `src/audio/audio-backend.js` and placeholder assets
    - `AudioBackend` (Web Audio / `HTMLAudioElement`), `FakeAudioBackend` recording calls, and the eight audio files in `assets/audio/` (correct, incorrect, tick, levelComplete, heartbeat, whisper, scream, jumpscare)
    - _Requirements: 12.1, 12.7_

  - [x] 11.2 Implement `src/audio/audio-manager.js`
    - `play`, `playLoop`, `stopLoop`, `stopAllLoops`, `setMuted` (silences playing loops), `onStateChange`
    - Calm: standard error sound once; Distortion: pitch shift 2-4 semitones down and heartbeat 80-100 BPM; Last_Life: louder, faster heartbeat plus a random whisper/scream clip every 8-15 s with no overlap; Game_Over: stop loops and play the jumpscare
    - Defer playback until the first user interaction; on load failure log one error naming the sound and continue
    - _Requirements: 4.6, 6.1, 6.5, 7.5, 8.3, 8.4, 9.3, 9.5, 9.7, 10.2, 10.8, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

  - [x] 11.3 Write property test for muting
    - **Property 37: Muting silences all sounds, unmuting restores normal volume**
    - **Validates: Requirements 12.5, 12.6**

  - [x] 11.4 Write property test for failing sounds
    - **Property 38: A failing sound does not block other sounds**
    - **Validates: Requirements 12.3**

  - [x] 11.5 Write unit tests for AudioManager with FakeAudioBackend
    - Exactly the sounds requested for each Corruption_State, eight-sound inventory, deferred playback, `stopAllLoops` on Run end or Menu, load failure does not throw
    - _Requirements: 16.4, 12.1, 12.2, 12.4_

- [x] 12. CorruptionRenderer and visuals
  - [x] 12.1 Create stylesheets and character assets
    - CSS referencing only design tokens (no hard-coded colors, fonts or spacing); Clean, Distortion and Last_Life Character variants in `assets/characters/`; jumpscare image (now the owl, see task 20); static overlay styles
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 8.1, 9.1_

  - [x] 12.2 Implement `src/render/corruption-renderer.js`
    - `applyState` for each state: Calm Clean style; Glitch layout offset, shake (200-500 ms every 3-6 s) and red flash (100-300 ms every 4-8 s); Distortion red-dominant background and 10-25% static; Last_Life darker red, higher static opacity, continuous shake; cleanup within 500 ms on state change
    - `playJumpscare` (jumpscare image 100% of game area within 300 ms, held 1.5-3 s) and `playStaticTransition` (1-2 s)
    - Honor `prefers-reduced-motion` with a static color change and cap flashes at 3 per second
    - _Requirements: 6.2, 6.3, 7.1, 7.2, 7.3, 7.6, 8.1, 8.2, 8.7, 9.1, 9.2, 10.1, 10.3, 10.4, 13.3, 13.4, 13.5, 13.7, 13.8_

  - [x] 12.3 Write property test for reduced motion
    - **Property 39: Reduced motion replaces animated effects with static changes**
    - **Validates: Requirements 13.7**

  - [x] 12.4 Write property test for flash rate
    - **Property 40: Flash rate is capped**
    - **Validates: Requirements 13.8**

  - [x] 12.5 Write unit tests for CorruptionRenderer
    - One jsdom test per Corruption_State for character variant, background and overlay opacity; cleanup timing on state change; jumpscare and static durations
    - _Requirements: 6.2, 6.3, 7.6, 8.2, 8.7, 9.2, 10.3, 10.4_

- [x] 13. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 14. App wiring and jumpscare flow
  - [x] 14.1 Create `index.html` and Menu in `src/app.js`
    - Title, Start, Restart, level list (locked Levels disabled and inert), Continue only when highest unlocked Level is above 1, mute toggle, "progress unavailable" indicator; Menu always in Clean style
    - Load tokens, levels and ProgressStore on startup
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.10, 12.5, 17.2_

  - [x] 14.2 Wire the quiz run screen
    - Question and options UI, confirm and feedback with Continue control, progress bar, lives indicator, Timer display with warning, red pulse in Distortion and Last_Life, tick sound at 5 s and below, Page Visibility pause/resume
    - Subscribe CorruptionRenderer, AudioManager and Text_Corruptor to the StateMachine; corrupt prompts and labels per state while evaluating answers against the original text
    - Level-complete and level-failed screens; show a load-error message for `LevelLoadError`
    - _Requirements: 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.11, 2.12, 4.2, 4.5, 4.6, 4.7, 4.8, 5.2, 8.5, 8.6, 9.4, 9.6_

  - [x] 14.3 Wire Game_Over: jumpscare, static, return to Menu
    - On Error_Counter 5: stop the Timer, stop loops, play the jumpscare sound and the jumpscare image (now the owl, see task 20), then static, then Menu within 500 ms; progress unchanged; ignore input during the sequence; continue visually if the sound fails
    - _Requirements: 1.9, 5.7, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_

  - [x] 14.4 Write property test for locked levels
    - **Property 34: Selecting a locked level is a no-op**
    - **Validates: Requirements 1.6**

  - [x] 14.5 Write property test for Game_Over progress
    - **Property 35: Game_Over preserves prior progress exactly**
    - **Validates: Requirements 10.6**

  - [x] 14.6 Write property test for input during jumpscare
    - **Property 36: Input is ignored during Jumpscare and static transition**
    - **Validates: Requirements 10.7**

  - [x] 14.7 Write end-to-end smoke test
    - Menu, then 5 incorrect answers, then Jumpscare triggered exactly once, then static, then Menu
    - _Requirements: 16.6_

- [x] 15. Documentation
  - [x] 15.1 Write `README.md`
    - Separate sections with exact commands and prerequisites for running the Game, running the Test_Suite, and editing Levels; note the Figma token fallback
    - _Requirements: 17.6, 13.6_

- [x] 16. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Spanish learning content (follow-up)
  - [x] 17.1 Rewrite `src/data/levels.json` with Spanish-learning questions
    - 5 Levels, at least 12 Questions per Level, keeping the existing schema and constraints (strictly increasing difficulty, non-increasing `timerDuration`, one correct option, at least 2 options)
    - English instructions, Spanish target content; Level 1 basic words, middle Levels phrases and common verbs, later Levels conjugation and grammar; include accented characters (ñ á é í ó ú ü ¿ ¡)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.6, 3.8, 17.4_

  - [x] 17.2 Update `tests/levels-data.test.js`
    - Replace the ASCII-only English check with a check that prompts contain English instructions and that Spanish content is valid (allowed characters include ñ á é í ó ú ü ¿ ¡); keep the structural checks
    - Extend Text_Corruptor tests (existing file, no duplicates) to assert accented characters count as single characters and that length bounds and corruption ratios hold for Spanish text
    - _Requirements: 3.6, 17.8, 16.2_

  - [x] 17.3 Update the language policy in Kiro configuration
    - Update `.kiro/steering/english-only.md`: code, comments, docs and UI text stay English; quiz content is bilingual by design; Text_Corruptor non-Latin output is the only other exception
    - Update the review item "English-only consistency" in the prompt of `.kiro/hooks/review-spec-steering-on-save.json` to language-policy consistency
    - _Requirements: 14.3, 15.2_

  - [x] 17.4 Update the README level-editing section
    - State that Levels contain Spanish learning content (English instructions plus Spanish content) and how to add accented characters
    - _Requirements: 17.6_

  - [x] 17.5 Checkpoint - Run `npm test`
    - Ensure all tests pass, ask the user if questions arise.

- [x] 18. Figma visual identity (follow-up)
  - [x] 18.1 Extract tokens and assets from the Figma reference
    - Call `get_design_context` and `get_variable_defs` on node `41:45` (fileKey `7JJpVbT05m1tO3JTepyONR`); if `get_variable_defs` returns no variables, derive values from the design context and, if needed, `get_screenshot`
    - Update `src/tokens/design-tokens.json` and `src/tokens/design-tokens.fallback.json` with the Clean_Style tokens from the design (`color`, `typography`, `radius`, `shadow`, `button`, `levelRow`)
    - Add `assets/icons/wordmark-doulingo-exe.svg` and the home/speaker/star/lock/chevron icon assets referenced by the Menu layout structure
    - _Requirements: 18.3, 18.5, 18.6_

  - [x] 18.2 Rebuild the global stylesheets to the reference design system
    - Update `src/styles/base.css` with the Ledge_Button (primary/secondary), card, header, eyebrow/heading typography and Level_Path row (current/unlocked/locked) styles, reading only `var(--...)` custom properties from `src/tokens/token-loader.js`
    - Update `src/tokens/token-loader.js` as needed to expose the new token groups as CSS custom properties
    - _Requirements: 18.4, 18.5, 18.7, 18.11, 18.12_

  - [x] 18.3 Rebuild the Menu markup and layout in `src/app.js`
    - Build the header (Main Menu button, Sound toggle), the two-column `menu-grid` (brand card with Wordmark/Start/Restart, path card with eyebrow/heading/Level_Path), and set `document.title` to `"doulingo.exe"`
    - Compute each Level_Path row's state (`current`/`unlocked`/`locked`) from `(levelNumber, highestUnlockedLevel)` and render the `LOCKED` tag only on locked rows
    - Update `tests/menu.test.js` with the structural, Wordmark/title, and `ledge-button` class assertions described in the design Testing Strategy
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.9_

  - [ ]* 18.4 Write property test for Level_Path row state
    - **Property 41: Level_Path row state matches the unlock boundary**
    - **Validates: Requirements 18.2**

  - [x] 18.5 Restyle the run screen and end screens
    - Update `src/run-screen.js` and `src/game-over.js` to use the shared card, Ledge_Button, typography and color tokens for the question/option buttons, feedback panel, lives indicator, progress bar, Timer, Level-complete, Level-failed and load-error displays
    - Extend the existing tests for these modules to assert the shared token-derived classes/custom properties are applied
    - _Requirements: 18.7_

  - [x] 18.6 Make corruption rendering degrade from the new Clean_Style
    - Update `src/styles/corruption.css` and `src/render/corruption-renderer.js` so Glitch/Distortion/Last_Life effects override token-derived custom properties (background tint, static opacity, shake) on top of the Req 18 baseline, instead of separate hard-coded palettes
    - Extend `tests/corruption-renderer.test.js` to assert the Menu always renders in Clean_Style regardless of the prior Corruption_State, and that Distortion/Last_Life visual values trace back to the Clean_Style tokens
    - _Requirements: 18.8, 18.9_

  - [x] 18.7 Responsive and accessibility pass
    - Add the below-768px single-column stacking rule for `menu-grid` in `base.css`, with no horizontal scrolling down to 320px
    - Add visible `:focus-visible` styling for every interactive element, verify keyboard operability of Start/Restart/level rows/options, and verify text contrast ratios of the token color pairs used for body and label text
    - Honor `prefers-reduced-motion` by replacing the Ledge_Button press animation and other interface transitions with an instant, non-animated change
    - Extend `tests/menu.test.js` (and `tests/corruption-renderer.test.js` for the reduced-motion button case) with these checks
    - _Requirements: 18.10, 18.13, 18.14_

  - [x] 18.8 Checkpoint - Run `npm test`
    - Ensure all tests pass, ask the user if questions arise.

- [x] 19. Documentation consistency (follow-up)
  - [x] 19.1 Add the docs-sync steering file
    - Create `.kiro/steering/docs-sync.md` with the sync rule, the "doulingo.exe" naming rule, the checklist and the code-first conflict rule
    - _Requirements: 14.8, 14.9, 14.10_

  - [x] 19.2 Add the docs and code consistency hooks
    - Create `.kiro/hooks/sync-docs-on-code-change.json` (code, levels, tokens, package and index saves prompt a markdown update) and `.kiro/hooks/sync-code-on-doc-change.json` (README, requirements, design and steering saves prompt a code check)
    - Both hooks use `emit-prompt.js` and never modify the saved file
    - _Requirements: 15.6, 15.7, 15.8_

  - [x] 19.3 Fix stale docs
    - Rename user-facing "Corrupted Quiz Game" mentions to "doulingo.exe" in `README.md`, the spec files and `costume-contest.md`; correct the level schema notes in `README.md` to match `src/quiz/level-data-loader.js`
    - _Requirements: 1.1, 14.8_

- [x] 20. Owl jumpscare (follow-up)
  - [x] 20.1 Export the owl image and update the docs mentions
    - Export the owl image from Figma node `33:31` (900x600) in file `7JJpVbT05m1tO3JTepyONR` through the Figma MCP into `assets/characters/owl-jumpscare.png`; keep `assets/characters/kiro-ghost.svg` unused or remove it
    - Update the `figma-tokens` steering file (node `33:31` as the Jumpscare_Reference) and the README mentions so they say owl instead of Kiro ghost
    - _Requirements: 10.1, 10.9, 10.10_

  - [x] 20.2 Restyle the jumpscare as an owl emerging from static on a death screen
    - Update `src/styles/corruption.css` and `src/render/corruption-renderer.js`: layers Death_Screen background, owl image (`--jumpscare-image` pointing to `assets/characters/owl-jumpscare.png`, cover-fit), static noise blend and optional red vignette; keep the zoom-in animation within 300 ms, the 1.5-3 s hold, the 1-2 s static transition and the reduced-motion behavior; show the Death_Screen with static when the image fails to load
    - Update `tests/corruption-renderer.test.js`, `tests/game-over.test.js` and `tests/e2e-smoke.test.js` for the owl layers, the image-load-failure fallback (same durations, Menu reached), the reduced-motion variant and the unchanged timings
    - _Requirements: 10.1, 10.3, 10.4, 10.5, 10.7, 10.9, 10.10, 10.11, 10.12, 13.7_

  - [x] 20.3 Checkpoint - Run `npm test`
    - Ensure all tests pass, ask the user if questions arise.

## Notes

- Task 20 replaces the Kiro ghost with the owl image from Figma node 33:31 in the Jumpscare; timings and sequence stay the same.
- Task 19 keeps markdown docs in sync with the code; it adds no code or test changes.
- Task 18 restyles the whole game to the Figma Menu reference (node 41:45); tasks 1 to 17 stay completed as originally delivered.
- Task 17 changes the quiz content language policy. Tasks 1 to 16 stay completed as originally delivered.
- Tasks marked with `*` are optional and can be skipped for a faster MVP, though the testing-policy steering file expects tests per iteration.
- Each task references specific requirements for traceability.
- Property tests validate universal correctness properties; unit tests cover specific examples and edge cases.
- The Last_Life bound conflict (Requirement 9.4 vs 11.5) is unresolved; the plan uses 40%-70%.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.1", "3.1", "4.1", "5.1", "6.1", "8.1", "11.1", "12.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "4.2", "4.3", "4.4", "4.5", "4.6", "4.7", "4.8", "4.9", "4.10", "5.2", "5.3", "5.4", "5.5", "6.2", "6.3", "6.4", "8.2", "11.2", "12.2"] },
    { "id": 3, "tasks": ["8.3", "8.4", "8.5", "8.6", "9.1", "11.3", "11.4", "11.5", "12.3", "12.4", "12.5"] },
    { "id": 4, "tasks": ["9.2", "9.3", "9.4", "9.5", "9.6", "9.7", "9.8", "9.9", "9.10", "9.11", "9.12"] },
    { "id": 5, "tasks": ["14.1"] },
    { "id": 6, "tasks": ["14.2"] },
    { "id": 7, "tasks": ["14.3"] },
    { "id": 8, "tasks": ["14.4", "14.5", "14.6", "14.7", "15.1"] },
    { "id": 9, "tasks": ["17.1", "17.3", "17.4"] },
    { "id": 10, "tasks": ["17.2"] },
    { "id": 11, "tasks": ["18.1"] },
    { "id": 12, "tasks": ["18.2"] },
    { "id": 13, "tasks": ["18.3"] },
    { "id": 14, "tasks": ["18.4", "18.5", "18.6"] },
    { "id": 15, "tasks": ["18.7", "19.1", "19.2"] },
    { "id": 16, "tasks": ["19.3"] },
    { "id": 17, "tasks": ["20.1"] },
    { "id": 18, "tasks": ["20.2"] },
    { "id": 19, "tasks": ["20.3"] }
  ]
}
```
