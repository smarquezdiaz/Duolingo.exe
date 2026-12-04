# Design Document

## Overview

doulingo.exe is a static, client-only web application (HTML/CSS/vanilla JavaScript, ES modules, no build server required at runtime although a lightweight static file server is used for local development). The application presents a Duolingo-style quiz flow that progressively "corrupts" its own presentation — visuals, character art, audio and question text — as the player answers incorrectly, culminating in a jumpscare and a return to the main menu.

The design is organized around a small set of independent, pure-logic modules (`StateMachine`, `TextCorruptor`, `Timer`, `ProgressStore`, `QuizEngine`) that have no DOM dependency and are therefore directly unit- and property-testable, plus a thin rendering/orchestration layer (`CorruptionRenderer`, `AudioManager`, `App`) that wires those modules to the DOM and to real browser APIs (`localStorage`, `HTMLAudioElement`/Web Audio, `requestAnimationFrame`, Page Visibility API).

Design tokens (color, typography, spacing, corner radii, character/state styles) are sourced from the project's Figma file via the Figma MCP at build/setup time and written into a single generated token file. If the Figma MCP is unavailable, a fallback token file ships in the repository so the game always starts.

**Figma_Reference (Req 18).** The Menu frame at node `41:45` (1438x689 desktop) of the same Figma file defines the Clean_Style: a "doulingo.exe" Wordmark, a two-column Menu layout (left card with Wordmark/Start/Restart, right card with the Level_Path), green/white/yellow Ledge_Button and card styling, and a rounded geometric sans typeface. This is the baseline look for the whole Game; every other screen (run screen, feedback, Level-complete/failed, load error) reuses the same tokens and component styles, and the Glitch/Distortion/Last_Life corruption effects are expressed as modifications of this baseline rather than as separately authored palettes.

## Architecture

### High-level module map

```mermaid
graph TD
    subgraph "Pure Logic (no DOM, 100% unit/property testable)"
        SM[StateMachine]
        TC[TextCorruptor]
        TM[Timer]
        PS[ProgressStore]
        QE[QuizEngine]
        LD[LevelData / Loader & Validator]
    end

    subgraph "Rendering & Browser Integration"
        CR[CorruptionRenderer]
        AM[AudioManager]
        APP[App / UI Controller]
    end

    subgraph "Data"
        LF[(levels.json)]
        TOK[(design-tokens.json)]
        LS[(localStorage)]
    end

    APP --> QE
    APP --> SM
    APP --> TM
    APP --> CR
    APP --> AM
    QE --> SM
    QE --> LD
    QE --> TM
    LD --> LF
    CR --> TC
    CR --> TOK
    AM --> TOK
    PS <--> LS
    APP --> PS
```

### Runtime flow (one Run)

```mermaid
sequenceDiagram
    participant Player
    participant App
    participant QuizEngine
    participant StateMachine
    participant Timer
    participant CorruptionRenderer
    participant AudioManager
    participant ProgressStore

    Player->>App: Select Start / Continue / Level
    App->>ProgressStore: getHighestUnlockedLevel()
    App->>QuizEngine: startRun(levelNumber)
    QuizEngine->>StateMachine: reset()
    StateMachine->>CorruptionRenderer: onStateChange(Clean)
    StateMachine->>AudioManager: onStateChange(Clean)
    QuizEngine->>Timer: start(timerDuration)
    loop each Question
        Player->>App: select option + confirm
        App->>QuizEngine: submitAnswer(optionId)
        QuizEngine->>Timer: stop()
        alt correct
            QuizEngine->>App: feedback(correct)
        else incorrect
            QuizEngine->>StateMachine: incrementError()
            StateMachine->>CorruptionRenderer: onStateChange(next)
            StateMachine->>AudioManager: onStateChange(next)
            QuizEngine->>App: feedback(incorrect)
        end
        App->>QuizEngine: next()
    end
    alt Error_Counter reached 5
        QuizEngine->>App: gameOver()
        App->>AudioManager: stopLoops(); playJumpscare()
        App->>CorruptionRenderer: playJumpscare() then staticTransition()
        App->>ProgressStore: (unchanged)
        App->>App: showMenu()
    else Level completed
        QuizEngine->>ProgressStore: unlockNext(levelNumber + 1)
        App->>App: showLevelComplete() then showMenu()/next level
    end
```

### Key architectural decisions

- **Pure core, impure shell.** `StateMachine`, `TextCorruptor`, `Timer`, `ProgressStore` and `QuizEngine` never touch the DOM, `window`, or timers directly where it would hurt testability; `Timer` abstracts the wall clock behind an injectable clock/scheduler so both real browser behavior and deterministic tests are supported. This separation is what makes property-based testing of Requirement 5 (state machine), Requirement 11 (text corruption), Requirement 4 (timer) and Requirement 2 (quiz engine) practical.
- **Single source of truth for Error_Counter.** Only `StateMachine` owns the Error_Counter and derives Corruption_State from it (Requirement 5.1, 5.3). `QuizEngine` asks `StateMachine` to increment; it never mutates state directly.
- **Observer notification, not polling.** `StateMachine` notifies `CorruptionRenderer`, `TextCorruptor` consumers and `AudioManager` via a synchronous callback/event mechanism so the 100 ms notification budget (Requirement 5.2, 5.6) is met trivially (notification is synchronous; any animation/sound start is what consumes time budget).
- **Deterministic corruption via seeded PRNG.** `TextCorruptor` takes an explicit integer seed and uses a small seeded PRNG (e.g., a mulberry32/xorshift implementation, no dependency needed) so Requirement 11.2 (same seed ⇒ same output) is satisfiable without relying on non-deterministic `Math.random()`.
- **Level data is pure JSON, validated at load.** Requirement 17.4 requires level/question edits with zero logic-code changes; `LevelData loader` validates and filters invalid questions (Requirement 2.10) and rejects levels that fall below `Lesson_Length` after filtering (Requirement 2.12, 3.7).
- **No server, no build requirement to run.** The app loads via native ES modules from static files; a single documented command (e.g. `npx serve` or a one-line Node static server script committed to the repo) satisfies Requirement 17.2 without introducing server-side logic.
- **Figma MCP is a setup-time concern, not a runtime dependency.** Tokens are fetched once during development/setup and written to `src/tokens/design-tokens.json`; the shipped game reads only that static file at runtime, so Requirement 13.1/13.6's 30-second budget and fallback apply to the token-generation script, not to player-facing page load.

## Components and Interfaces

### StateMachine

Owns the Error_Counter and derived Corruption_State; pure logic, no DOM.

```javascript
// Corruption_State values, in increasing severity order
export const CorruptionState = Object.freeze({
  CLEAN: 'Clean',
  CALM: 'Calm',
  GLITCH: 'Glitch',
  DISTORTION: 'Distortion',
  LAST_LIFE: 'Last_Life',
  GAME_OVER: 'Game_Over',
});

export class StateMachine {
  /** @param {{onStateChange?: (state: string, errorCount: number) => void}} [listeners] */
  constructor(listeners) {}

  /** Current Error_Counter, integer 0..5 */
  get errorCount() {}

  /** Current Corruption_State, derived from errorCount */
  get corruptionState() {}

  /** Registers a listener invoked synchronously on every state change (fires for
   *  Corruption_Renderer, Text_Corruptor consumers and Audio_Manager alike). */
  subscribe(listener) {}

  /** Increments Error_Counter by 1, clamped at 5; no-op (no notification) if already 5. */
  registerIncorrectAnswer() {}

  /** No-op: correct answers leave errorCount/corruptionState unchanged (Req 5.8). */
  registerCorrectAnswer() {}

  /** Resets errorCount to 0 and corruptionState to Clean; always notifies listeners. */
  reset() {}
}
```

### TextCorruptor

Pure function module. No instance state; seed and state are explicit inputs so calls are referentially transparent (Requirement 11.2).

```javascript
/**
 * @param {string} text - original text; must not be mutated or returned by reference
 * @param {string} corruptionState - one of CorruptionState values
 * @param {number} seed - integer seed; same seed + same inputs => same output
 * @returns {string} corrupted text
 * @throws {TextCorruptionError} if corruptionState is invalid or text is null
 */
export function corruptText(text, corruptionState, seed) {}

export class TextCorruptionError extends Error {}
```

Corruption ratio targets by state (used internally, validated by Property 5/6):
- `Clean`, `Calm`, `Glitch`: 0% corrupted (identity).
- `Distortion`: up to 40% of characters corrupted (scramble order or illegible glyph substitution).
- `Last_Life`: 40%–70% of characters replaced with non-Latin letters/symbols, length preserved exactly for this state (Requirement 9.4).

### Timer

Pure/injectable-clock module representing the per-question countdown.

```javascript
export class Timer {
  /**
   * @param {number} durationSeconds
   * @param {{now?: () => number, setInterval?: Function, clearInterval?: Function}} [clock]
   *        injectable clock for deterministic tests; defaults to real browser timers
   */
  constructor(durationSeconds, clock) {}

  /** Remaining seconds, whole number, rounded up; never below 0 */
  get remainingSeconds() {}

  /** Fraction 0..1 of remaining time / durationSeconds, for the progress bar width */
  get remainingFraction() {}

  start(onTick, onExpire) {}
  /** Stops countdown and retains the current remaining value (Req 4.3) */
  stop() {}
  /** Pauses, holding remaining value (Req 4.7) */
  pause() {}
  /** Resumes from held value unless value is 0 or already stopped (Req 4.7, 4.8) */
  resume() {}
  get isExpired() {}
  get isStopped() {}
}
```

`App` wires `document.visibilitychange` to `pause()`/`resume()` to satisfy Requirement 4.7–4.8, and wires warning styling / tick sound scheduling to the `onTick` callback (Requirement 4.6).

### QuizEngine

Orchestrates a Run: question sequencing, answer evaluation, progress bar, lives indicator, level completion/failure.

```javascript
export class QuizEngine {
  /** @param {{levelData: LevelDataLoader, stateMachine: StateMachine, timerFactory: (duration:number)=>Timer}} deps */
  constructor(deps) {}

  /** Loads and validates the given level, returns a Run handle or throws LevelLoadError */
  startRun(levelNumber) {}

  get currentQuestion() {}
  get progressFraction() {}       // answered / lessonLength
  get livesRemaining() {}         // 5 - errorCount
  get errorCount() {}

  /** Records the selected option, evaluates correctness, updates StateMachine,
   *  locks further changes for this question. Returns {correct: boolean}. */
  submitAnswer(optionId) {}

  /** Called by Timer.onExpire; equivalent to an incorrect submission (Req 4.4). */
  handleTimerExpired() {}

  /** Advances to next question, or signals levelComplete / levelFailed / gameOver. */
  advance() {}

  get runStatus() {}  // 'in-progress' | 'level-complete' | 'level-failed' | 'game-over'
}

export class LevelLoadError extends Error {}
```

### LevelData (loader & validator)

```javascript
/** Loads levels.json, validates structure, filters invalid questions (Req 2.10),
 *  and rejects levels with too few valid questions (Req 2.12, 3.7). */
export class LevelDataLoader {
  constructor(source /* URL, path, or in-memory object for tests */) {}
  async load() {}                       // returns Level[] or throws
  getLevel(levelNumber) {}
  validateQuestion(question) {}         // returns {valid: boolean, violation?: string}
}
```

### ProgressStore

```javascript
export class ProgressStore {
  /** @param {Storage} [storage] - injectable (defaults to window.localStorage) */
  constructor(storage) {}

  /** Returns highest unlocked level; 1 if unreadable/missing (Req 1.8) */
  getHighestUnlockedLevel() {}

  /** Unlocks levelNumber if greater than current highest; persists immediately */
  unlockLevel(levelNumber) {}

  /** Resets highest unlocked level to 1 */
  reset() {}

  /** True if storage was unreadable on last read, to drive the "progress unavailable" UI */
  get isUnavailable() {}
}
```

### CorruptionRenderer

```javascript
export class CorruptionRenderer {
  constructor(rootElement, tokens) {}
  /** Applies the full visual treatment (background, static overlay, character
   *  variant, shake/glitch/flash animation) for the given state. */
  applyState(corruptionState) {}
  playJumpscare() {}            // returns a Promise resolved when the owl display ends (Req 10.1, 10.3, 10.9-10.12)
  playStaticTransition() {}     // returns a Promise resolved when static ends
  /** Respects prefers-reduced-motion (Req 13.7) and the 3-flashes/second cap (Req 13.8). */
}
```

#### Jumpscare layers (Req 10.1, 10.9, 10.10, 10.11, 10.12)

The Jumpscare keeps the existing timing: the zoom-in animation reaches full coverage within 300 ms, the owl is held for 1.5-3 s, then the FNAF-style static transition runs for 1-2 s, then the Menu appears. The Jumpscare is a full-area overlay with these layers, back to front:

1. **Death_Screen**: a near-black background with a dark-red radial glow (`.jumpscare__bg`), using the token colors `color.deathScreen` and `color.deathScreenRed` (custom properties `--color-death-screen` and `--color-death-screen-red`, identical in `design-tokens.json` and `design-tokens.fallback.json`).
2. **Owl image**: `.jumpscare__owl` with `background-image: var(--jumpscare-image)`, where `--jumpscare-image` is set to `url("assets/characters/owl-jumpscare.png")`. It uses `background-size: cover` and `background-position: center`, so it fills 100% of the game area without distortion. The zoom-in animation (scale 0.4 to 1 in 250 ms) applies to this layer. A CSS filter (contrast, reduced saturation, lower brightness and a red tint) and reduced opacity make the owl look dim and emerging from the dark.
3. **Static noise blend**: the Static_Overlay (`.jumpscare__static`) on top, with `mix-blend-mode: screen` and flickering noise and scanlines, so the static shows over and through the owl.
4. **Red vignette**: `.jumpscare__vignette`, a dark-red edge gradient (`color.deathScreenEdge`, `--color-death-screen-edge`) above the static to deepen the death-screen look.

The renderer creates the four layers as `aria-hidden` children of `.jumpscare` at construction. `playJumpscare` still toggles `.jumpscare--active` on the container, and the layer animations run only while that class is present.

**Source asset.** The owl image is exported from Figma node `33:31` (900x600) in the project Figma file through the Figma MCP. It shows a large green owl face with yellow-green glowing edges, big white eyes with dark pupils and an orange beak on a near-black background. The image is a static asset and is not a design token.

**Image-load failure (Req 10.11).** The renderer sets `--jumpscare-image` to the owl URL and preloads the image at construction through an injectable `imageLoader(url)` option that returns a Promise (by default an `Image` element). The preload never blocks or delays `playJumpscare`. If loading fails (rejected Promise or thrown error), the renderer sets `--jumpscare-image` to `none`, so layers 1, 3 and 4 still display the Death_Screen with static. The hold and static-transition durations stay the same, and the sequence still ends at the Menu.

**Reduced motion (Req 10.12).** With `prefers-reduced-motion` (the media query or the renderer's `game-area--reduced-motion` class), the zoom-in animation of `.jumpscare__owl` and the flicker of `.jumpscare__static` are disabled, so the layers show as a static display. The durations stay the same.

### AudioManager

Designed with an injectable/test-double-friendly interface (Requirement 12.7).

```javascript
/** @typedef {'correct'|'incorrect'|'tick'|'levelComplete'|'heartbeat'|'whisper'|'scream'|'jumpscare'} SoundId */

export class AudioManager {
  /** @param {{backend?: AudioBackend}} [opts] - defaults to a real Web Audio/HTMLAudioElement backend */
  constructor(opts) {}

  /** Plays a one-shot sound; no-op audibly (but still "requested") while muted. */
  play(soundId) {}
  /** Starts a looping sound (heartbeat); returns a handle for stopLoop(). */
  playLoop(soundId, { bpm } = {}) {}
  stopLoop(handle) {}
  stopAllLoops() {}
  setMuted(muted) {}
  get isMuted() {}
  /** Reacts to StateMachine notifications to start/stop state-specific audio. */
  onStateChange(corruptionState) {}
}

/** Minimal seam a test double must implement; production backend wraps Web Audio API. */
export class AudioBackend {
  load(soundId, url) {}
  /** @returns {{stop: () => void}} */
  play(soundId, { loop = false, pitchShift = 0, volume = 1 } = {}) {}
}

/** In-memory test double recording calls without producing audible output. */
export class FakeAudioBackend extends AudioBackend { /* records calls for assertions */ }
```

### App (UI controller)

Wires DOM events to the modules above, owns menu/run/jumpscare screen transitions, and is the only module that reads/writes `document`, `window.localStorage` (via `ProgressStore`), and the Page Visibility API.

### Menu layout structure (Req 18.1, 18.2, 18.3, 18.4, 18.10)

The Menu markup built by `App` mirrors the Figma_Reference frame (node `41:45`):

```
<header class="menu-header">
  <button class="menu-header__home">home-icon + "MAIN MENU"</button>
  <button class="menu-header__sound">speaker-icon + "Sound: On|Off"</button>
</header>
<main class="menu-grid">                 <!-- stacks to one column below 768px -->
  <section class="menu-card menu-card--brand">
    <img class="menu-wordmark" src="assets/characters/wordmark-doulingo-exe.svg" alt="doulingo.exe">
    <button class="ledge-button ledge-button--primary">play-icon + "Start"</button>
    <button class="ledge-button ledge-button--secondary">restart-icon + "Restart"</button>
    <!-- Continue button (Req 1.2) reuses ledge-button--primary styling -->
  </section>
  <section class="menu-card menu-card--path">
    <p class="menu-eyebrow">LESSON PATH</p>
    <h2 class="menu-heading">Choose a level</h2>
    <ol class="level-path">
      <li class="level-row level-row--current">star-badge, "Level N", chevron</li>
      <li class="level-row level-row--unlocked">star-badge, "Level N", chevron</li>
      <li class="level-row level-row--locked" aria-disabled="true">lock-badge, "Level N", "LOCKED"</li>
      ...
    </ol>
  </section>
</main>
```

`document.title` is set to `"doulingo.exe"` (Req 18.3). Row state is a pure function of `(levelNumber, highestUnlockedLevel)`: `current` when `levelNumber === highestUnlockedLevel`, `unlocked` when `levelNumber < highestUnlockedLevel`, `locked` when `levelNumber > highestUnlockedLevel` (see Property 41). Every `ledge-button` and `level-row` reads its fill/ledge/badge colors from the token-derived CSS custom properties (Req 18.4, 18.5). The same `ledge-button`, card and typography classes are reused, unmodified, by the run screen, feedback panel, Level-complete/failed screens and the load-error message (Req 18.7), so Glitch/Distortion/Last_Life effects in `corruption.css` only ever override a small set of token-derived custom properties (background tint, static opacity, shake) on top of this shared baseline (Req 18.8).

## Data Models

### Level / Question (levels.json)

The game teaches Spanish to English speakers. Prompts carry English instructions; target-language text and options are Spanish. Level difficulty maps to Spanish learning: Level 1 basic words, middle Levels phrases and common verbs, later Levels conjugation and grammar. `TextCorruptor` must operate on whole characters (code points, with NFC-normalized input) so that ñ, á, é, í, ó, ú, ü, ¿ and ¡ count as one character each (Req 17.8).

```typescript
interface QuestionData {
  id: string;
  prompt: string;           // English instruction plus Spanish or English target text (Req 3.6)
  options: string[];        // length >= 2; Spanish_Content or English translations, may include ñ á é í ó ú ü ¿ ¡
  correctOptionIndex: number;
  difficulty: number;       // 1..10
}

interface LevelData {
  number: number;           // 1..10, consecutive
  difficulty: number;       // 1..10, strictly increasing across levels
  timerDuration: number;    // seconds, 10..120, non-increasing across levels
  lessonLength: number;     // 1..50
  questions: QuestionData[]; // >= 5 within this level's difficulty range
}

interface LevelsFile {
  levels: LevelData[];
}
```

### Design tokens (design-tokens.json)

```typescript
interface DesignTokens {
  color: Record<string, string>;        // includes brandGreen, brandGreenDark (ledge), brandRed, brandRedGlow,
                                         // star, cardBg, cardBorder, pageBg, lockedBg, lockedText, textDark
  typography: {
    fontFamily: Record<string, string>; // "body": "<Figma font>, system-ui, 'Segoe UI Rounded', sans-serif"
    fontSize: Record<string, string>;
    fontWeight: Record<string, string>;
    letterSpacing: Record<string, string>; // for uppercase eyebrow/label text
  };
  spacing: Record<string, string>;
  radius: Record<string, string>;       // includes card (~28px) and button (~16px) radii
  shadow: Record<string, string>;       // card drop shadow, wordmark drop shadow, red glow
  button: {
    primary: LedgeButtonStyle;          // Start: solid green fill + darker green ledge
    secondary: LedgeButtonStyle;        // Restart: white fill + grey border + light-grey ledge
  };
  levelRow: {
    current: LevelRowStyle;             // light green fill/border, yellow star badge
    unlocked: LevelRowStyle;
    locked: LevelRowStyle;              // grey fill, lock badge, LOCKED tag
  };
  character: {
    clean: CharacterStyle;
    distortion: CharacterStyle;
    lastLife: CharacterStyle;
  };
  states: Record<CorruptionStateKey, StateStyle>; // Glitch/Distortion/Last_Life derive from `color`/`shadow` above
                                                    // via multipliers (e.g. redChannelMultiplier), not separate hex values
}

interface LedgeButtonStyle {
  fill: string;
  ledgeColor: string;   // bottom edge, darker than fill
  ledgeHeight: string;
  textColor: string;
  borderColor?: string;
}

interface LevelRowStyle {
  fill: string;
  border: string;
  badge: string;        // star or lock badge color
  labelColor: string;
  tagText?: string;      // "LOCKED" for the locked style
}
```

`src/tokens/token-loader.js` exposes these tokens as CSS custom properties (e.g. `--color-brand-green`, `--radius-card`, `--button-primary-ledge-color`) on `document.documentElement` at startup, so every stylesheet (`base.css`, `corruption.css`) reads values through `var(--...)` and contains zero hard-coded color, font or spacing literals (Req 13.2, 18.5).

### Progress (localStorage)

```typescript
// key: "corrupted-quiz-game:progress"
interface ProgressRecord {
  highestUnlockedLevel: number; // >= 1
}
```

### Runtime Run state (in-memory, not persisted)

```typescript
interface RunState {
  levelNumber: number;
  questionIndex: number;
  errorCount: number;          // mirrors StateMachine.errorCount
  corruptionState: CorruptionStateKey;
  answeredCount: number;
  currentOptionLocked: boolean;
}
```

> **Requirements conflict flagged for the user:** Requirement 9.4 states Last_Life corrupts "at least 20% and at most 40%" of characters, while Requirement 11.5 states Last_Life corrupts "at least 40% and at most 70%" of characters. These two bounds cannot both hold. This design and the properties below adopt **Requirement 11's bounds (40%–70%)** as the authoritative numeric contract for `TextCorruptor`, since Requirement 11 is the dedicated, mechanically precise specification for that module (it also defines rounding and the "corrupted character" definition that 9.4 lacks). Requirement 9.4's other content (non-Latin substitution, length preservation) is retained. Please confirm this resolution or supply the intended bound during requirements review.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Error_Counter to Corruption_State mapping

For all integer Error_Counter values from 0 to 5, `StateMachine.corruptionState` equals the fixed mapping: 0→Clean, 1→Calm, 2→Glitch, 3→Distortion, 4→Last_Life, 5→Game_Over.

**Validates: Requirements 5.1**

### Property 2: Error_Counter stays within bounds

For all sequences of `registerIncorrectAnswer()` and `registerCorrectAnswer()` calls applied to a `StateMachine` starting from any valid initial errorCount (0–5), the resulting errorCount is always an integer between 0 and 5 inclusive.

**Validates: Requirements 5.3**

### Property 3: Incrementing at the maximum is a no-op

For any `StateMachine` whose errorCount is already 5, calling `registerIncorrectAnswer()` leaves errorCount at 5, leaves corruptionState at Game_Over, and triggers no additional listener notification.

**Validates: Requirements 5.4**

### Property 4: Correct answers never change state

For all `StateMachine` instances at any valid errorCount (0–5), calling `registerCorrectAnswer()` leaves errorCount and corruptionState unchanged.

**Validates: Requirements 5.8**

### Property 5: Reset always returns to Clean

For any `StateMachine` at any prior errorCount (0–5), calling `reset()` results in errorCount 0, corruptionState Clean, and notifies all subscribed listeners with that value.

**Validates: Requirements 5.6, 3.5**

### Property 6: State notifications are consistent across listeners

For any sequence of errorCount-changing operations on a `StateMachine` with multiple subscribed listeners, every listener invoked for a given change receives the same corruptionState value.

**Validates: Requirements 5.2**

### Property 7: Incorrect answers increment the Error_Counter by exactly one (until the cap)

For any `QuizEngine` run state with errorCount strictly less than 5, submitting an incorrect answer or letting the Timer expire results in errorCount increasing by exactly 1, and the resulting corruptionState matches Property 1's mapping.

**Validates: Requirements 2.6, 4.4**

### Property 8: Correct answers never change the Error_Counter

For any `QuizEngine` run state at any errorCount (0–5), submitting a correct answer leaves errorCount unchanged.

**Validates: Requirements 2.6, 5.8**

### Property 9: Lives indicator mirrors Error_Counter

For all errorCount values from 0 to 5, `QuizEngine.livesRemaining` equals `5 - errorCount`.

**Validates: Requirements 2.8, 9.6**

### Property 10: Question order is preserved

For any valid array of Questions assigned to a Level, `QuizEngine` presents them in the exact order they appear in the Level data, starting with the first element.

**Validates: Requirements 2.1**

### Property 11: Exactly Lesson_Length questions are presented

For any Level whose `lessonLength` is an integer from 1 to 50 and whose valid question pool is at least `lessonLength`, a completed Run presents exactly `lessonLength` questions.

**Validates: Requirements 2.2**

### Property 12: Progress fraction is answered-over-lessonLength

For all values of answeredCount (0 to lessonLength) and lessonLength (1 to 50), `QuizEngine.progressFraction` equals `answeredCount / lessonLength`, bounded within [0, 1].

**Validates: Requirements 2.3**

### Property 13: Answer submission locks the question

For any Question and any valid option selected and confirmed, a subsequent attempt to submit a different option for that same Question is rejected and does not change the recorded answer or the Error_Counter.

**Validates: Requirements 2.4**

### Property 14: Malformed questions are rejected and excluded

For any generated Question lacking a correct option, containing more than one correct option, or containing fewer than 2 options, `LevelDataLoader.validateQuestion` reports it invalid with a violation reason, and the Level built from a pool containing it excludes that Question from the presented set.

**Validates: Requirements 2.10**

### Property 15: Reaching 5 errors before the last question fails the level without unlocking

For any Level and any point before its last Question, if the Error_Counter reaches 5, the Run status becomes level-failed and the highest unlocked level recorded in `ProgressStore` is not increased.

**Validates: Requirements 2.11**

### Property 16: Completing a level with 0–4 errors unlocks the next level

For any Level completed with a final errorCount from 0 to 4, the Run status becomes level-complete and `ProgressStore.getHighestUnlockedLevel()` becomes at least `levelNumber + 1`.

**Validates: Requirements 2.7**

### Property 17: Levels with insufficient valid questions never start

For any Level whose data yields fewer valid Questions (after filtering malformed ones and ones outside the Level's difficulty range) than its `lessonLength`, `QuizEngine.startRun` throws `LevelLoadError` and does not mutate `ProgressStore`.

**Validates: Requirements 2.12, 3.4, 3.7**

### Property 18: Level difficulty strictly increases

For any array of Level definitions, the level-array validator reports valid only if each Level's difficulty rating is a strictly greater integer (1–10) than the previous Level's.

**Validates: Requirements 3.2**

### Property 19: Level Timer_Duration is non-increasing

For any array of Level definitions, the level-array validator reports valid only if each Level's `timerDuration` (10–120s) is less than or equal to the previous Level's `timerDuration`.

**Validates: Requirements 3.3**

### Property 20: Timer counts down and clamps at zero

For any duration (10–120s) and any sequence of simulated clock ticks, `Timer.remainingSeconds` decreases monotonically with elapsed time, never goes below 0, and never exceeds the configured duration.

**Validates: Requirements 4.1**

### Property 21: Timer display formulas are consistent

For any `remainingSeconds` and `durationSeconds` pair (0 ≤ remaining ≤ duration), the displayed whole-second value equals `ceil(remainingSeconds)` and `remainingFraction` equals `remainingSeconds / durationSeconds`, expressible as a 0–100% bar width.

**Validates: Requirements 4.2**

### Property 22: Stopping the timer freezes its value

For any running `Timer`, calling `stop()` at any elapsed point retains `remainingSeconds` at that exact value regardless of further elapsed simulated time.

**Validates: Requirements 4.3**

### Property 23: Pause/resume preserves held value and honors resume guards

For any running `Timer` and any point at which `pause()` is called, the held `remainingSeconds` value does not decrease while paused for any elapsed simulated time, and calling `resume()` continues counting down from exactly the held value — except when the held value is 0 or the Timer is already stopped, in which case `resume()` is a no-op.

**Validates: Requirements 4.7, 4.8**

### Property 24: Text corruption is deterministic

For any text string, any valid Corruption_State, and any integer seed, two separate calls to `corruptText` with identical arguments return character-for-character identical strings, and neither call mutates the original input string.

**Validates: Requirements 11.2, 11.6**

### Property 25: Clean, Calm and Glitch leave text unchanged

For all text strings and for Corruption_State in {Clean, Calm, Glitch}, `corruptText` returns the input unchanged.

**Validates: Requirements 11.3, 7.4**

### Property 26: Distortion corrupts at most 40% of characters

For all text strings and any seed, `corruptText(text, 'Distortion', seed)` differs from the input in at most `floor(0.4 * length(text))` character positions (counting substitutions, insertions and removals as corrupted characters).

**Validates: Requirements 11.4, 8.5**

### Property 27: Last_Life corrupts between 40% and 70% of characters

For all text strings and any seed, `corruptText(text, 'Last_Life', seed)` differs from the input in at least `floor(0.4 * length(text))` and at most `floor(0.7 * length(text))` character positions, using the same corrupted-character definition as Property 26.

**Validates: Requirements 11.5** (see conflict note above regarding Requirement 9.4)

### Property 28: Last_Life preserves text length exactly

For all text strings, `corruptText(text, 'Last_Life', seed).length` equals `text.length`.

**Validates: Requirements 9.4**

### Property 29: Empty input always yields empty output

For all valid Corruption_State values, `corruptText('', state, seed)` returns `''`.

**Validates: Requirements 11.7**

### Property 30: Output length is bounded for every state

For all text strings and all valid Corruption_State values, the absolute difference between `corruptText(text, state, seed).length` and `text.length` is at most `0.2 * text.length + 2`.

**Validates: Requirements 11.8**

### Property 31: Invalid inputs are rejected

For any string that is not one of the five valid Corruption_State values, or for `text === null`, `corruptText` throws `TextCorruptionError` and does not return a string.

**Validates: Requirements 11.9**

### Property 32: ProgressStore unlock is monotonic and persists

For any sequence of `unlockLevel(n)` calls with arbitrary level numbers, `getHighestUnlockedLevel()` after the sequence equals the maximum `n` passed (or 1 if none), and this value is unchanged by reloading a new `ProgressStore` instance backed by the same storage.

**Validates: Requirements 16.5**

### Property 33: Restart resets progress to Level 1

For any prior highest-unlocked-level value, calling `reset()` makes `getHighestUnlockedLevel()` return 1, and this persists across a reload of `ProgressStore`.

**Validates: Requirements 1.7, 16.5**

### Property 34: Selecting a locked level is a no-op

For any highest-unlocked-level value and any Level number strictly greater than it, invoking the Menu's level-select action for that Level starts no Run and leaves `ProgressStore` and the current Menu state unchanged.

**Validates: Requirements 1.6**

### Property 35: Game_Over preserves prior progress exactly

For any highest-unlocked-level value held immediately before the Error_Counter reaches 5, the value returned by `ProgressStore.getHighestUnlockedLevel()` after the Jumpscare/static sequence completes and the Menu is shown again is identical to the value held before Game_Over.

**Validates: Requirements 10.6**

### Property 36: Input is ignored during Jumpscare and static transition

For any sequence of `submitAnswer` calls attempted while `QuizEngine.runStatus` is in the jumpscare or static-transition phase, errorCount and any score value remain unchanged after each attempted call.

**Validates: Requirements 10.7**

### Property 37: Muting silences all sounds, unmuting restores normal volume

For any sequence of `play`/`playLoop` calls interleaved with `setMuted(true)`/`setMuted(false)`, every call made while muted (including sounds already looping when mute is enabled) reaches the backend with zero audible output, and every call made after unmuting reaches the backend at normal volume.

**Validates: Requirements 12.5, 12.6**

### Property 38: A failing sound does not block other sounds

For any one of the eight sound ids configured to fail on `load` in the test double, `AudioManager` logs one error naming that id, skips its playback, and successfully requests playback for every other sound id.

**Validates: Requirements 12.3**

### Property 39: Reduced motion replaces animated effects with static changes

For any Corruption_State that normally applies a shake, flash or glitch animation, when `prefers-reduced-motion` is enabled, `CorruptionRenderer.applyState` applies a non-animated static color change instead, producing no motion and no repeated flashing.

**Validates: Requirements 13.7**

### Property 40: Flash rate is capped

For any sequence of requested flash events with arbitrary timestamps, `CorruptionRenderer` allows at most 3 flashes to render within any sliding one-second window.

**Validates: Requirements 13.8**

### Property 41: Level_Path row state matches the unlock boundary

For any number of Levels and any value of the highest unlocked Level within that range, every Level_Path row's rendered state equals `current` when its Level number equals the highest unlocked Level, `unlocked` when its Level number is less than the highest unlocked Level, and `locked` (with the "LOCKED" tag present) when its Level number is greater than the highest unlocked Level.

**Validates: Requirements 18.2**

## Error Handling

| Condition | Detection | Handling |
|---|---|---|
| `ProgressStore` read throws or returns malformed data | `ProgressStore.getHighestUnlockedLevel()` catch block | Treat highest unlocked as 1, set `isUnavailable = true`, Menu hides Continue and shows an "progress unavailable" indicator (Req 1.8) |
| Level data file missing/unreadable or fails schema validation | `LevelDataLoader.load()` | Reject the returned promise with `LevelLoadError`; `App` shows an error message naming the Level and keeps the current screen/progress unchanged (Req 2.12, 17.5) |
| Individual Question malformed (no/duplicate correct option, <2 options) | `LevelDataLoader.validateQuestion()` | Exclude the Question from the Level; log `console.error` with level number, question id, and violated rule (Req 2.10) |
| Level ends up with fewer valid Questions than `lessonLength` after filtering | `QuizEngine.startRun()` | Throw `LevelLoadError`; do not start the Run; Menu/App shows "Level cannot be loaded" (Req 2.12, 3.7) |
| `corruptText` called with invalid Corruption_State or `null` text | Argument validation at top of `corruptText` | Throw `TextCorruptionError`; caller (CorruptionRenderer) must not swallow this during development, but production rendering paths only ever pass validated state values sourced from `StateMachine` |
| Audio asset fails to load | `AudioBackend.load()` rejects | `AudioManager` logs one console error naming the sound id, marks that id unplayable for the Run, and continues; other sounds unaffected (Req 12.3, 6.5, 9.7, 10.8) |
| Figma MCP unavailable, times out (30s), or errors during token generation | Token-generation script catch/timeout | Fall back to the committed `design-tokens.fallback.json`; leave any previously generated `design-tokens.json` untouched; do not surface an error to the player; documented in steering (Req 13.6) |
| Hook fails to deliver its prompt to the agent | Hook runner error callback | Display an error naming the hook and the triggering file; the saved file is left unmodified (Req 15.5, 15.6) |
| `localStorage` write throws (quota, privacy mode) | `ProgressStore.unlockLevel`/`reset()` catch block | Keep the in-memory value for the current session, surface `isUnavailable`, do not crash the Run |
| Figma MCP returns empty variable definitions for node `41:45` | `scripts/generate-tokens.js` checks `get_variable_defs` result | Derive Design_Tokens from `get_design_context`/`get_screenshot` of the node instead, and write the derived values to both `design-tokens.json` and `design-tokens.fallback.json` (Req 18.6) |
| Wordmark font fails to load (offline, blocked network) | `document.fonts` load failure / `font-display` fallback timeout | Render text with the system rounded sans-serif fallback already listed in the font stack; no error shown to the player (Req 18.11) |

## Testing Strategy

### Approach

The pure-logic modules (`StateMachine`, `TextCorruptor`, `Timer`, `ProgressStore`, `QuizEngine`, `LevelDataLoader`) are covered by a combination of:

- **Property-based tests** (primary coverage tool for these modules) using **fast-check** (chosen for vanilla JavaScript/Node, no framework lock-in, integrates with any test runner).
- **Unit tests** for specific examples, edge cases and error-message content that are not naturally expressed as universal properties (e.g., exact log message format, fixed single-state visual assertions).

The DOM/browser-integration layer (`CorruptionRenderer`, `AudioManager`'s real backend, `App`) is covered by:

- **Unit tests against the `AudioBackend`/`FakeAudioBackend` seam** for all audio call-shape assertions (Requirement 12.7).
- **Example-based tests** for fixed single-state visual/audio assertions (Requirements 6–10, 13 example items identified in the prework analysis) using DOM assertions against a test render target (e.g., jsdom or a headless browser).
- **Manual/visual verification** for subjective aesthetic requirements explicitly marked "no" in the prework (e.g., Req 3.6 and 3.8: questions are Spanish-learning content with English instructions and difficulty that progresses from basic words to phrases, verbs and grammar; Req 7.1 layout difference "feel").

### Property-Based Test Configuration

- Library: **fast-check** (`fc.assert(fc.property(...), { numRuns: 100 })` or higher).
- Every property test is tagged with a comment in the format: `// Feature: corrupted-quiz-game, Property {number}: {property title}`.
- Each of Properties 1–40 above is implemented as exactly one `fc.property` test with a minimum of 100 runs.
- Generators:
  - `fc.integer({min:0,max:5})` for Error_Counter values.
  - `fc.string()` / `fc.unicodeString()` plus explicit empty-string and 1-character cases for `TextCorruptor` inputs (Property 29 is folded into the same generator via `fc.constant('')`, consistent with the prework's edge-case guidance).
  - `fc.array` of synthetic `QuestionData` (including deliberately malformed shapes via `fc.oneof`) for `LevelDataLoader` properties.
  - A fake/controllable clock (`{ now, advance(ms) }`) injected into `Timer` for Properties 20–23, avoiding real wall-clock waits in tests.
  - `fc.array(fc.record({levelNumber, timerDuration, difficulty}))` sorted/shuffled for Level-array validator properties (18, 19).

### Unit and Integration Tests

- `StateMachine`: listener subscription/unsubscription, exact notification payload shape.
- `QuizEngine`: specific example scenarios from Requirement 16.3(a)-(e).
- `AudioManager`: the 8-sound inventory check (Req 12.1), deferred-playback-after-interaction scenario (Req 12.2), `stopAllLoops` on Run end/Menu (Req 12.4).
- `CorruptionRenderer`: one example test per Corruption_State asserting the fixed visual contract described in Requirements 6–9 (character variant, background treatment, overlay opacity), and the state-transition cleanup timing (Req 7.6, 8.7).
- Owl Jumpscare (Req 10.1, 10.9-10.12): example tests in `tests/corruption-renderer.test.js` assert the layer order (Death_Screen, owl, static), `--jumpscare-image` pointing to `assets/characters/owl-jumpscare.png`, cover-fit sizing, the unchanged 300 ms / 1.5-3 s / 1-2 s timings, the image-load-failure fallback (Death_Screen plus static, same durations, Menu reached) and the reduced-motion variant. `tests/game-over.test.js` and `tests/e2e-smoke.test.js` keep asserting the Menu return, ignored input and unchanged progress. The image load is replaced by a stub; no audio other than the Audio_Manager test double is used.
- `ProgressStore`: Requirement 16.5 scenarios (unlock persists, continue resumes, restart clears).
- End-to-end smoke test: a full Run from Menu → 5 incorrect answers → Jumpscare → static → Menu, asserting the Jumpscare triggers exactly once (Req 16.6).
- Level data integrity test: validates the shipped `levels.json` against Requirements 3.1–3.4 structurally (level count, numbering, difficulty/timer monotonicity, question counts) as a one-time example test, independent of the generic validator properties (18, 19) which test the validator function itself against arbitrary generated inputs.
- Menu visual identity (Req 18): example-based DOM tests for the header/two-card/Level_Path structure, the Wordmark asset reference and `document.title`, the `ledge-button` class present on Start/Restart/options/Confirm/Continue, the stacked single-column layout at viewport widths below 768px, the token-derived CSS custom properties resolving to non-empty values on `:root`, and a static scan asserting `base.css`/`corruption.css` contain no hard-coded color/font/spacing literals. Accessibility example tests (`tests/accessibility.test.js`) cover `:focus-visible` styling, full keyboard operability of Start/Restart/level rows/options, and computed contrast ratios for the token color pairs used for body and label text. The token-generation script gets a smoke test against a fixture Figma response with populated variables and a fixture with empty variables (Req 18.6).

### Test Runner and CI Entry Point

- Single command (e.g. `npm test`) runs the entire `Test_Suite` without manual input, using a runner (e.g. Node's built-in test runner or Vitest in `--run` mode — **not** watch mode) that reports pass/fail per test by name, prints total pass/fail counts, and exits non-zero on any failure (Req 16.7).
- The same single command (e.g. `npm start`) serves the static files; no server-side logic is introduced (Req 17.1, 17.2).

## Proposed Folder Structure

```
corrupted-quiz-game/
├── index.html
├── package.json
├── README.md                          # run / test / edit-levels instructions (Req 17.6)
├── src/
│   ├── app.js                         # App: UI controller, DOM wiring
│   ├── state/
│   │   └── state-machine.js           # StateMachine, CorruptionState
│   ├── text/
│   │   └── text-corruptor.js          # corruptText, TextCorruptionError, seeded PRNG
│   ├── timer/
│   │   └── timer.js                   # Timer
│   ├── quiz/
│   │   ├── quiz-engine.js             # QuizEngine
│   │   └── level-data-loader.js       # LevelDataLoader, validateQuestion
│   ├── progress/
│   │   └── progress-store.js          # ProgressStore
│   ├── render/
│   │   └── corruption-renderer.js     # CorruptionRenderer
│   ├── audio/
│   │   ├── audio-manager.js           # AudioManager
│   │   └── audio-backend.js           # AudioBackend (real), FakeAudioBackend (test double)
│   ├── data/
│   │   └── levels.json                # Level/Question data (Req 17.4)
│   └── tokens/
│       ├── design-tokens.json         # generated from Figma MCP (includes Req 18 Clean_Style tokens)
│       ├── design-tokens.fallback.json
│       └── token-loader.js            # maps tokens onto CSS custom properties (Req 18.5)
├── scripts/
│   └── generate-tokens.js             # Figma MCP token-generation script (setup-time only), node 41:45 for Menu
├── assets/
│   ├── audio/                         # 8 sound files
│   ├── characters/                    # Clean / Distortion / Last_Life variants, owl-jumpscare.png (Figma node 33:31, Req 10.9)
│   └── icons/                         # wordmark-doulingo-exe.svg, home/speaker/star/lock/chevron icons (Req 18.3)
├── tests/
│   ├── state-machine.property.test.js
│   ├── text-corruptor.property.test.js
│   ├── timer.property.test.js
│   ├── quiz-engine.property.test.js
│   ├── level-data-loader.property.test.js
│   ├── progress-store.property.test.js
│   ├── audio-manager.test.js
│   ├── corruption-renderer.test.js
│   ├── e2e.smoke.test.js
│   ├── menu.test.js                   # Req 18 structure, wordmark, title, ledge-button
│   ├── accessibility.test.js          # Req 18.10, 18.13, 18.14: contrast, focus-visible, 768px, reduced motion, keyboard
│   └── property/
│       └── p41-level-row-state.test.js # Property 41 (Req 18.2)
└── .kiro/
    ├── steering/
    │   ├── costume-contest.md         # Req 14.2
    │   ├── english-only.md            # Req 14.3 (English UI/code/docs; bilingual quiz content)
    │   ├── corruption-states.md       # Req 14.4
    │   ├── testing-policy.md          # Req 14.5
    │   ├── figma-tokens.md            # Req 14.6
    │   └── docs-sync.md               # Req 14.8, 14.9, 14.10 (docs and code stay consistent)
    └── hooks/
        ├── emit-prompt.js                 # shared read-only helper (Req 15.3, 15.4, 15.6)
        ├── generate-tests-on-save.json    # Req 15.1
        ├── review-spec-steering-on-save.json  # Req 15.2
        ├── sync-docs-on-code-change.json  # Req 15.7
        └── sync-code-on-doc-change.json   # Req 15.8
```

## Figma Token Strategy

1. **Setup-time generation.** `scripts/generate-tokens.js` runs once during project setup (and can be re-run on demand) using the Figma MCP against `https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween`. It fetches colors, typography, spacing and corner radii and writes them to `src/tokens/design-tokens.json`, the single source of truth every stylesheet/style module references (Req 13.1, 13.2).
2. **Timeout and fallback.** The script enforces a 30-second timeout on the MCP call. If the MCP is unavailable, errors, or exceeds the timeout, the script leaves any existing `design-tokens.json` untouched and the runtime `App` loads `design-tokens.fallback.json` (bright saturated colors, rounded sans-serif typeface) instead — selected at runtime by checking whether `design-tokens.json` exists/parses, falling back silently with no player-facing error (Req 13.6).
3. **Runtime independence.** The shipped game never calls the Figma MCP itself; `App`/`CorruptionRenderer`/`AudioManager` read whichever token file resolved at setup time. This keeps the "no server-side code" and fast-load requirements (Req 17.1, 17.2) unaffected by MCP availability at play time.
4. **Documentation.** `.kiro/steering/figma-tokens.md` records the Figma file URL and the rule that tokens come only from the MCP-generated file, never hard-coded (Req 14.6).
5. **Menu reference node.** For the Clean_Style, the script calls `get_design_context` and `get_variable_defs` against node `41:45` (the 1438x689 desktop Menu frame). If `get_variable_defs` returns no variables, the script falls back to deriving token values from `get_design_context` (and, if needed, `get_screenshot` for visual confirmation) and writes the derived values into both `design-tokens.json` and `design-tokens.fallback.json` (Req 18.5, 18.6).

