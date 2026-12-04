# doulingo.exe

doulingo.exe is a Duolingo-style quiz game that corrupts as you make mistakes. It starts as a bright, friendly lesson. Each wrong answer or expired timer makes the visuals, audio and text more distorted, and the fifth error in a Run ends it with a Kiro ghost jumpscare and a return to the main menu. Built for the Kiroween Costume Contest.

The main menu shows the "doulingo.exe" wordmark, a brand card with the Start, Continue (after Level 1 is passed) and Restart buttons, and a Level_Path card listing every Level as current, unlocked or locked. The menu always uses the bright Clean style.

The game teaches Spanish to English speakers. The interface (buttons, labels, feedback and error messages) is in English, and the quiz content mixes English instructions with Spanish target words and options.

## Running the game

### Prerequisites

- Node.js 18 or newer (the static server and the token script use built-in `node:` modules and `fetch`).
- npm (bundled with Node.js).
- A modern desktop browser with ES module support.

### Commands

```bash
npm install
npm start
```

Then open <http://localhost:3000> in your browser.

`npm start` runs `node scripts/serve.js`, a small static file server with no server-side game logic. The default port is 3000. To use another port, set `PORT`:

```bash
PORT=8080 npm start
```

The game is then available at `http://localhost:8080`.

## Running the test suite

### Prerequisites

- Node.js and npm as above.
- Dependencies installed with `npm install` (Vitest, fast-check and jsdom are dev dependencies).

### Command

```bash
npm test
```

This runs `vitest --run --reporter=verbose`. It runs once and exits, so it also works in CI. Unit, integration and property-based tests (fast-check, in `tests/property/`) all run. Audio is replaced only by the Audio_Manager test double. `tests/accessibility.test.js` checks WCAG contrast (at least 4.5:1) for the token text pairs, focus-visible and reduced-motion CSS rules, and keyboard operation.

## Editing levels

Levels live in `src/data/levels.json`. Edit that file only. No logic code needs to change. Restart is not required, so reload the page after saving.

### Spanish learning content

Levels contain Spanish learning content. Each Question pairs an English instruction with Spanish target content: the prompt tells the player what to do in English, and the Spanish words, phrases or options are what they learn.

- Write instructions in English (for example `Choose the Spanish word for "dog".`).
- Write target words, phrases and answer options in Spanish.
- Accented and special characters are allowed: `ñ á é í ó ú ü ¿ ¡` and their uppercase forms. Type them directly. Do not use escape sequences or HTML entities.
- Save `src/data/levels.json` as UTF-8, or the characters will display incorrectly.
- Everything outside the quiz content (code, comments, docs, UI text) stays in English.

### Difficulty and topic progression

Match the topic to the Level's `difficulty` so the game gets harder as it corrupts:

| Level difficulty | Suggested topics |
|---|---|
| Lowest (Level 1) | Basic words: greetings, colors, numbers, animals, food. |
| Middle | Common phrases and everyday verbs. |
| Highest (later Levels) | Verb conjugation and grammar (tenses, gender and number agreement, ser vs. estar). |

Keep each Question's `difficulty` inside its Level's range, and keep `timerDuration` equal or shorter as topics get harder.

### Schema

```json
{
  "levels": [
    {
      "number": 1,
      "difficulty": 1,
      "timerDuration": 60,
      "lessonLength": 10,
      "questions": [
        {
          "id": "l1-q1",
          "prompt": "Choose the Spanish word for \"dog\".",
          "options": ["perro", "gato", "pájaro"],
          "correctOptionIndex": 0,
          "difficulty": 1
        }
      ]
    }
  ]
}
```

| Field | Type | Rule |
|---|---|---|
| `levels` | array | Non-empty array of Levels. The shipped file has 5 Levels. |
| `number` | integer | Integer of at least 1. Use consecutive numbers starting at 1 (1, 2, 3, ...). |
| `difficulty` | integer | 1 to 10, strictly increasing from one Level to the next. |
| `timerDuration` | number | Seconds per Question, 10 to 120. Must be equal to or shorter than the previous Level's value. |
| `lessonLength` | integer | Number of Questions asked per Run, at least 1 (default 10). |
| `questions` | array | At least 5 valid Questions, and at least `lessonLength`. The shipped Levels have 14 or 15. |
| `questions[].id` | string | Identifier, used in error logs. |
| `questions[].prompt` | string | Question text: an English instruction, plus Spanish target content where needed. Accents allowed (UTF-8). |
| `questions[].options` | string[] | At least 2 options, normally Spanish. Accents allowed (UTF-8). |
| `questions[].correctOptionIndex` | integer | Index into `options` of the single correct option. |
| `questions[].difficulty` | integer | 1 to 10, within the Level's difficulty range. |

### What happens with invalid data

- A malformed Question (fewer than 2 options, or no valid single correct option) is skipped. The loader logs a `console.error` naming the Level number, the Question id and the violated rule.
- If a Level has fewer valid Questions than `lessonLength` (or fewer than 5), the Level is rejected and the game shows a "Level cannot be loaded" message. Saved progress is unchanged.
- A missing or unreadable file, or a broken Level structure (missing field, non-increasing difficulty, increasing timer, invalid `lessonLength`), is also rejected with an error.

After editing, run `npm test`. The level data integrity tests check the shipped file against these rules.

## Design tokens and the Figma fallback

All colors, typography, spacing and corner radii come from one file, `src/tokens/design-tokens.json`. It is generated from the Figma file <https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween> through the Figma MCP. Tokens are never hard-coded elsewhere. The Menu frame (Figma node `41:45`) defines the Clean style that every screen starts from. Corruption effects modify that style instead of replacing it.

Generate or refresh the tokens at setup time (not at page load):

```bash
node scripts/generate-tokens.js
```

The script reads two optional environment variables: `FIGMA_MCP_URL` (default `https://mcp.figma.com/mcp`) and `FIGMA_MCP_TOKEN` (bearer token).

**Fallback behavior.** If the Figma MCP is unavailable, does not answer within 30 seconds, or returns an error:

- The script prints a warning, leaves any existing `src/tokens/design-tokens.json` unchanged, and exits with code 0.
- At runtime the game uses `src/tokens/design-tokens.json` when it exists and parses. Otherwise it loads `src/tokens/design-tokens.fallback.json` (bright saturated colors, rounded sans-serif typeface).
- The game starts normally and shows no error to the player.
