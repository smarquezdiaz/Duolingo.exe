# Docs Sync

Code and markdown docs describe the same game and must not drift apart.

## Rule

Whenever code changes a business rule, requirement, game name or branding, level schema, command, UI behavior or language policy, the same change MUST update every affected markdown doc before the iteration is marked complete:

- `README.md`
- `.kiro/specs/*/requirements.md`
- `.kiro/specs/*/design.md`
- `.kiro/specs/*/tasks.md`
- `.kiro/steering/*.md`

## Naming

- The product name is **doulingo.exe**. Use it in every user-facing mention (README title and intro, spec introductions and glossaries, steering prose).
- `corrupted-quiz-game` is an internal identifier (spec folder name and `package.json` name). It may stay as is. Do not rename it just to match the product name.

## Checklist

Before marking an iteration complete, check each item against the code and fix the docs:

- [ ] Name and branding: `GAME_TITLE` in `src/app.js`, the title in `index.html`, the wordmark asset, README title and intro.
- [ ] Commands and ports: `scripts` in `package.json`, the default port in `scripts/serve.js`, the token script usage.
- [ ] Level schema and rules: `src/data/levels.json` fields, level count, difficulty and `timerDuration` rules, `lessonLength`, the loader validation in `src/quiz/level-data-loader.js`.
- [ ] Corruption states and numeric bounds: `src/state/`, `src/text/`, `src/render/`, `src/timer/` against `.kiro/steering/corruption-states.md` and the spec.
- [ ] Language policy: English UI, code and docs; English instructions plus Spanish learning content in quizzes (`english-only.md`).
- [ ] Figma tokens and design reference: file URL, node `41:45`, `src/tokens/*.json`, `scripts/generate-tokens.js`, fallback behavior.
- [ ] Spec folder structure listing in `design.md`, and the task list in `tasks.md`.

## Conflicts between code and docs

If code and docs disagree, check the code behavior first. Then either correct the docs to match the code, or, when the code looks wrong against an explicit requirement, report the discrepancy to the user instead of silently changing either side.
