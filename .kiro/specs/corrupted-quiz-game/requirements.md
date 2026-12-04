# Requirements Document

## Introduction

doulingo.exe is a Duolingo-inspired quiz web application built for the Kiroween hackathon, Costume Contest category. The game opens as a bright, friendly lesson with a cheerful character, sound effects and a countdown timer. Each wrong answer corrupts the game: visuals, audio, characters and question text degrade through five error states. The fifth error ends the game with an owl jumpscare (a green owl face emerging from static on a dark death screen), FNAF-style static, and a return to the main menu. Levels increase in difficulty so the player eventually loses.

The learning goal is Spanish: the player is an English speaker who learns Spanish vocabulary, translation, basic phrases and simple grammar. The UI language is English. All code, comments, documentation and UI text (buttons, menus, feedback and error messages) are in English. Quiz content is bilingual by design: Question instructions are in English and the target-language words, phrases and options are Spanish. Visual design tokens (colors, typography, spacing, character and state styles) come from the project Figma file through the Figma MCP. The Menu design in the Figma_Reference defines the Clean_Style, and that style carries through every screen of the Game. The Kiro configuration (steering files and agent hooks) is part of the deliverable. The scope is a playable vertical slice that can be verified the same day.

## Glossary

- **Game**: The doulingo.exe web application.
- **Menu**: The main menu screen of the Game.
- **Quiz_Engine**: The component that loads levels, presents questions, evaluates answers and tracks progress.
- **Level**: An ordered set of Questions with a defined difficulty rating.
- **Question**: A quiz item with prompt text, answer options, one correct option and a difficulty rating. Each Question teaches Spanish to an English speaker.
- **Spanish_Content**: The Spanish words, phrases and options inside a Question. Spanish_Content may contain the characters ñ, á, é, í, ó, ú, ü, ¿ and ¡.
- **Instruction_Text**: The English text of a Question prompt that tells the player what to do, for example "Translate to Spanish".
- **Lesson_Length**: The number of Questions in one Level. The default is 10, configurable in the Level configuration.
- **Error_Counter**: The count of wrong answers and timer expirations in the current run, from 0 to 5.
- **Corruption_State**: The state derived from the Error_Counter. States are Clean (0 errors), Calm (1), Glitch (2), Distortion (3), Last_Life (4) and Game_Over (5).
- **State_Machine**: The component that maps the Error_Counter to the Corruption_State and notifies other components of changes.
- **Timer**: The per-question countdown shown to the player.
- **Timer_Duration**: The seconds given for one Question. The base value is configurable.
- **Corruption_Renderer**: The component that applies visual effects (background tint, static, shake, glitch, character deformation) for the current Corruption_State.
- **Text_Corruptor**: The component that transforms Question text into scrambled, illegible or foreign-symbol text according to the Corruption_State.
- **Audio_Manager**: The component that plays, distorts and schedules sound effects, heartbeat and whisper clips.
- **Character**: The on-screen mascot shown during the quiz, with one visual variant per Corruption_State.
- **Jumpscare**: The Game_Over sequence showing the owl image blended with the Static_Overlay over a dark death screen, followed by a static transition.
- **Jumpscare_Reference**: The Figma node `33:31` (900x600) in the same Figma file as the Figma_Reference. It is the source of the owl image: a large green owl face with yellow-green glowing edges, big white eyes with dark pupils and an orange beak on a near-black background. The exported asset is `assets/characters/owl-jumpscare.png`.
- **Death_Screen**: The near-black or dark-red background with a vignette that fills the game area behind the owl during the Jumpscare.
- **Static_Overlay**: A full-screen noise effect that imitates analog TV static.
- **Run**: One play session from the start of a Level until a Level is completed or the Error_Counter reaches 5.
- **Progress_Store**: The component that persists the highest unlocked Level in browser local storage.
- **Design_Tokens**: Colors, typography, spacing and component styles obtained from the Figma file through the Figma MCP.
- **Figma_Reference**: The Figma node `41:45` (1438x689 desktop Menu frame) in the file `https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween` (fileKey `7JJpVbT05m1tO3JTepyONR`). It defines the Clean visual identity of the whole Game.
- **Wordmark**: The "doulingo.exe" logo. "doulingo" is rendered in chunky lime-green rounded display type with a thick dark outline and drop shadow, tilted. ".exe" uses the same style on a skewed dark-red panel with a red glow. The Wordmark is a corrupted parody of a bright Duolingo-style app.
- **Clean_Style**: The bright visual identity defined by the Figma_Reference: greens, white, light grey, a yellow star accent, a rounded geometric sans typeface, rounded cards, and buttons with a darker bottom ledge. All Corruption_States degrade from the Clean_Style.
- **Ledge_Button**: A button with a solid fill, a rounded corner and a darker bottom edge that shrinks when the button is pressed (3D press effect).
- **Level_Path**: The vertical list of Level rows in the Menu, where each row is in the current, unlocked or locked state.
- **Kiro_Config**: The steering files in `.kiro/steering/` and the agent hooks in `.kiro/hooks/`.
- **Test_Suite**: The automated tests covering behavior and error states.

## Requirements

### Requirement 1: Main Menu and Navigation

**User Story:** As a player, I want a main menu with clear options, so that I can start, continue or restart the game.

#### Acceptance Criteria

1. WHEN the Game loads, THE Menu SHALL display the Game title, a Start button, a Restart button, and a Level selection list containing one entry for every Level, within 2 seconds of load completion.
2. WHEN the Menu is displayed AND the Progress_Store contains a highest unlocked Level greater than 1, THE Menu SHALL display a Continue button that starts a Run at the highest unlocked Level when selected.
3. WHEN the Menu is displayed AND the highest unlocked Level in the Progress_Store is 1, THE Menu SHALL NOT display the Continue button.
4. WHEN the player selects the Start button, THE Quiz_Engine SHALL start a Run at Level 1.
5. WHEN the player selects a Level that is unlocked, THE Quiz_Engine SHALL start a Run at that Level within 1 second of the selection.
6. THE Menu SHALL display every Level whose number is greater than the highest unlocked Level as disabled, and selecting a disabled Level SHALL start no Run and SHALL leave the Menu state and the Progress_Store unchanged.
7. WHEN the player selects the Restart button, THE Progress_Store SHALL reset the highest unlocked Level to 1 and THE Quiz_Engine SHALL start a Run at Level 1.
8. IF the Progress_Store cannot be read when the Game loads, THEN THE Menu SHALL treat the highest unlocked Level as 1, hide the Continue button, and display an indication that saved progress is unavailable.
9. WHEN the Jumpscare ends, THE Game SHALL display the Menu within 1 second, with the Restart button available and, WHERE the highest unlocked Level is greater than 1, the Continue button available.
10. THE Menu SHALL render in the Clean visual style regardless of the Corruption_State of the previous Run.

### Requirement 2: Duolingo-Style Quiz Flow

**User Story:** As a player, I want a short lesson with immediate feedback, so that the game feels like a familiar language-learning quiz.

#### Acceptance Criteria

1. WHEN a Run starts, THE Quiz_Engine SHALL present the Questions of the selected Level one at a time in the order defined in the Level data file, starting with the first Question.
2. THE Quiz_Engine SHALL present a Level with a number of Questions equal to the Lesson_Length defined in the Level configuration, where Lesson_Length is an integer from 1 to 50.
3. WHEN a Question is answered and confirmed, THE Quiz_Engine SHALL update the progress bar to show the number of answered Questions divided by the Lesson_Length, displayed as a fill from 0% to 100%, within 100 ms.
4. WHEN the player selects exactly one answer option and confirms, THE Quiz_Engine SHALL mark the answer correct or incorrect within 100 ms and SHALL prevent further changes to the selected option for that Question.
5. WHEN an answer is correct, THE Quiz_Engine SHALL display positive feedback and a Continue control, and WHEN the player activates the Continue control, THE Quiz_Engine SHALL present the next Question.
6. WHEN an answer is incorrect, THE Quiz_Engine SHALL increment the Error_Counter by 1, display an error message indicating the answer was incorrect, and display the Continue control.
7. WHEN the player completes the last Question of a Level with an Error_Counter from 0 to 4, THE Quiz_Engine SHALL display a Level-complete screen and THE Progress_Store SHALL unlock the next Level.
8. THE Quiz_Engine SHALL display a lives indicator showing 5 minus the Error_Counter remaining lives, with a value from 0 to 5, and SHALL update it within 100 ms of each Error_Counter change.
9. THE Quiz_Engine SHALL load Levels and Questions from a data file that defines the Lesson_Length, Timer_Duration (in seconds) and Question set of each Level.
10. IF a Level data file entry has no correct option, more than one correct option, or fewer than 2 options for a Question, THEN THE Quiz_Engine SHALL reject that Question, exclude it from the Level, and log an error identifying the Level, the Question and the violated rule.
11. IF the Error_Counter reaches 5 before the last Question of a Level is completed, THEN THE Quiz_Engine SHALL end the Run, display a Level-failed screen, and THE Progress_Store SHALL keep the next Level locked.
12. IF the data file is missing, unreadable, or yields fewer valid Questions than the Lesson_Length of a Level, THEN THE Quiz_Engine SHALL not start that Level and SHALL display an error message indicating the Level cannot be loaded.

### Requirement 3: Level Difficulty Progression

**User Story:** As a player, I want each level to be harder than the last, so that the game becomes unwinnable over time.

#### Acceptance Criteria

1. THE Quiz_Engine SHALL provide at least 3 Levels and at most 10 Levels in the initial release, numbered consecutively starting at 1.
2. THE Quiz_Engine SHALL assign each Level a difficulty rating that is an integer from 1 to 10 and is strictly greater than the difficulty rating of the previous Level.
3. THE Quiz_Engine SHALL assign each Level a Timer_Duration of 10 to 120 seconds that is less than or equal to the Timer_Duration of the previous Level.
4. THE Quiz_Engine SHALL include in each Level at least 5 Questions, and only Questions whose difficulty rating is within the Level difficulty rating range.
5. WHEN a Level above Level 1 starts, THE Quiz_Engine SHALL set the Error_Counter to 0 and the Corruption_State to Clean before displaying the first Question of that Level.
6. THE Quiz_Engine SHALL present Questions that teach Spanish (vocabulary, English-to-Spanish and Spanish-to-English translation, basic phrases and simple grammar), with Instruction_Text in English, target-language words and options in Spanish_Content, and feedback text in English.
7. IF a Level contains fewer than 5 Questions within its difficulty rating range when it is about to start, THEN THE Quiz_Engine SHALL not start that Level, SHALL display an error message indicating that the Level cannot be loaded, and SHALL keep the player's current progress unchanged.
8. THE Quiz_Engine SHALL map Level difficulty to Spanish learning so that Level 1 contains basic words, middle Levels contain phrases and common verbs, and later Levels contain verb conjugation and grammar.

### Requirement 4: Countdown Timer

**User Story:** As a player, I want a visible countdown for each question, so that I feel time pressure.

#### Acceptance Criteria

1. WHEN a Question is displayed, THE Timer SHALL start counting down from the Timer_Duration of the Level, decreasing the remaining time by 1 second every 1 second (±100 ms), and SHALL never display a value below 0.
2. WHILE the Timer is counting down, THE Timer SHALL display the remaining time as a whole number of seconds (rounded up) and a bar whose filled width equals remaining time divided by Timer_Duration, expressed as a percentage from 100% to 0%.
3. WHEN the player submits an answer before the Timer reaches 0, THE Timer SHALL stop within 100 ms and SHALL retain the remaining value displayed at the moment of submission.
4. IF the Timer reaches 0 before the player submits an answer, THEN THE Quiz_Engine SHALL treat the Question as answered incorrectly, increment the Error_Counter by exactly 1, and disable further answer submission for that Question.
5. WHILE the Corruption_State is Distortion or Last_Life, THE Timer SHALL display the countdown text and bar in red with a pulsing animation that repeats once per second (±200 ms).
6. WHILE the remaining time is 5 seconds or less and greater than 0, THE Timer SHALL display a warning style that is visually different from the default style and THE Audio_Manager SHALL play one tick sound each second, starting at the moment the remaining time first becomes 5 and ending when it reaches 1.
7. WHILE the browser tab is not in focus, THE Timer SHALL pause and hold its remaining value, and WHEN the tab regains focus, THE Timer SHALL resume counting down from the held value.
8. IF the Timer is paused and the held value is 0 or the player has already submitted an answer, THEN THE Timer SHALL NOT resume counting down on tab focus regain.

### Requirement 5: Corruption State Machine

**User Story:** As a player, I want the game to degrade with each mistake, so that the tension builds toward the finale.

#### Acceptance Criteria

1. THE State_Machine SHALL map an Error_Counter of 0 to Clean, 1 to Calm, 2 to Glitch, 3 to Distortion, 4 to Last_Life and 5 to Game_Over.
2. WHEN the Error_Counter changes, THE State_Machine SHALL update the Corruption_State and notify the Corruption_Renderer, Text_Corruptor and Audio_Manager within 100 ms of the change, with all three notified for the same Corruption_State value.
3. THE State_Machine SHALL keep the Error_Counter as an integer between 0 and 5 inclusive.
4. IF an incorrect answer is registered while the Error_Counter is 5, THEN THE State_Machine SHALL leave the Error_Counter at 5, keep the Corruption_State as Game_Over, and send no additional notifications.
5. THE State_Machine SHALL change the Corruption_State only in response to an Error_Counter change or a Run reset.
6. WHEN a Run ends or restarts, THE State_Machine SHALL reset the Error_Counter to 0 and the Corruption_State to Clean, and notify the Corruption_Renderer, Text_Corruptor and Audio_Manager within 100 ms.
7. WHEN the Error_Counter reaches 5, THE Quiz_Engine SHALL stop the Timer and start the Jumpscare within 100 ms.
8. WHEN a correct answer is registered, THE State_Machine SHALL leave the Error_Counter and the Corruption_State unchanged.

### Requirement 6: Calm State (1 Error)

**User Story:** As a designer, I want the first error to feel normal, so that the player suspects nothing.

#### Acceptance Criteria

1. WHEN the Error_Counter changes from 0 to 1, THE Audio_Manager SHALL play the standard error sound exactly once, starting within 100 ms of the change, with no other error or corruption sound playing during the standard error sound's playback.
2. WHILE the Corruption_State is Calm, THE Corruption_Renderer SHALL display the Clean visual style, with no corruption effects (glitch, distortion, or color shift) visible on any rendered frame.
3. WHILE the Corruption_State is Calm, THE Character SHALL use the Clean variant, with no other Character variant displayed on any rendered frame.
4. WHEN the Error_Counter changes from 0 to 1, THE Corruption_State SHALL be Calm within 100 ms of the change.
5. IF the standard error sound fails to play (asset missing or audio device unavailable), THEN THE Audio_Manager SHALL continue without sound, retain the Calm state with the Clean visual style and Clean variant, and not retry playback.

### Requirement 7: Glitch State (2 Errors)

**User Story:** As a designer, I want the second error to look like a software bug, so that the player is unsettled without overt horror.

#### Acceptance Criteria

1. WHEN the Error_Counter becomes 2, THE Quiz_Engine SHALL display the error message within 500 milliseconds, using a layout that differs from the Calm state in at least one of the following: element position offset of at least 8 pixels, text rotation of at least 2 degrees, or element order.
2. WHILE the Corruption_State is Glitch, THE Corruption_Renderer SHALL apply a glitch or shake animation to the Character for a duration of 200 to 500 milliseconds, repeated at randomized intervals between 3 and 6 seconds.
3. WHILE the Corruption_State is Glitch, THE Corruption_Renderer SHALL flash the background red for a duration of 100 to 300 milliseconds, repeated at randomized intervals between 4 and 8 seconds, and SHALL restore the original background color after each flash.
4. WHILE the Corruption_State is Glitch, THE Text_Corruptor SHALL leave Question text identical, character for character, to the original Question text.
5. WHILE the Corruption_State is Glitch, THE Audio_Manager SHALL play good-feedback sounds at the same pitch, speed, and volume as in the Calm state, with no distortion effect applied.
6. IF the Corruption_State changes from Glitch to any other state, THEN THE Corruption_Renderer SHALL stop the glitch animation and red flash within 500 milliseconds and restore the Character and background to the visual appearance of the new state.

### Requirement 8: Distortion State (3 Errors)

**User Story:** As a designer, I want the third error to visibly corrupt the world, so that the player feels the game is going wrong.

#### Acceptance Criteria

1. WHILE the Corruption_State is Distortion, THE Character SHALL use a deformed variant whose silhouette differs from the default variant by a horizontal or vertical scale or skew of 5% to 15%.
2. WHILE the Corruption_State is Distortion, THE Corruption_Renderer SHALL apply a background whose red channel is at least 1.5 times its green and blue channels, and a Static_Overlay with opacity between 10% and 25%.
3. WHILE the Corruption_State is Distortion, THE Audio_Manager SHALL play each good-feedback sound with a pitch shift of 2 to 4 semitones downward or a distortion effect applied.
4. WHILE the Corruption_State is Distortion, THE Audio_Manager SHALL play a looping heartbeat at a rate between 80 and 100 beats per minute.
5. WHEN a Question prompt is displayed while the Corruption_State is Distortion, THE Text_Corruptor SHALL transform between 20% and 40% of the letters in the prompt by scrambling their order or substituting illegible glyphs.
6. WHEN a Question is displayed while the Corruption_State is Distortion, THE Text_Corruptor SHALL leave the text of every answer option unaltered or altered in at most 20% of its letters, so that the correct option remains distinguishable by its content and the Question remains answerable.
7. IF the Corruption_State changes from Distortion to any other state, THEN THE Corruption_Renderer, Audio_Manager, Character and Text_Corruptor SHALL stop all Distortion effects within 500 milliseconds.

### Requirement 9: Last Life State (4 Errors)

**User Story:** As a designer, I want the fourth error to feel dangerous, so that the final life is tense.

#### Acceptance Criteria

1. WHILE the Corruption_State is Last_Life, THE Character SHALL display a fully deformed uncanny variant that is visually distinct from the variant shown in Distortion.
2. WHILE the Corruption_State is Last_Life, THE Corruption_Renderer SHALL render the quiz container with a darker red background than in Distortion, a Static_Overlay with higher opacity than in Distortion, and a continuous shake with no pauses between shake cycles.
3. WHILE the Corruption_State is Last_Life, THE Audio_Manager SHALL play a looping heartbeat at a higher volume and a higher beats-per-minute rate than the heartbeat in Distortion.
4. WHILE the Corruption_State is Last_Life, THE Text_Corruptor SHALL replace at least 20% and at most 40% of the characters in the Question text, each option text and each interface label with non-Latin letters or symbols, and SHALL keep the original text length unchanged.
5. WHILE the Corruption_State is Last_Life, THE Audio_Manager SHALL play one randomly selected clip from a set of whisper, scream and foreign-language clips at each interval, with the interval chosen randomly between 8 and 15 seconds, and SHALL NOT start a new clip while a previous clip is still playing.
6. WHILE the Corruption_State is Last_Life, THE Quiz_Engine SHALL display the lives indicator showing exactly 1 remaining life out of 5 total lives.
7. IF an audio clip or the heartbeat fails to load or play in Last_Life, THEN THE Audio_Manager SHALL skip that audio, continue all visual effects without interruption, and retry the next scheduled clip at its next interval.

### Requirement 10: Game Over and Jumpscare

**User Story:** As a player, I want a dramatic ending after the fifth error, so that the final moment is memorable.

#### Acceptance Criteria

1. WHEN the Error_Counter becomes 5, THE Game SHALL display the owl Jumpscare, with a zoom-in animation, covering 100% of the visible game area within 300 ms.
2. WHEN the Jumpscare starts, THE Audio_Manager SHALL stop the heartbeat and whisper clips within 100 ms and start playing the jumpscare sound within 100 ms.
3. WHEN the Jumpscare starts, THE Jumpscare SHALL display the owl for a duration between 1.5 and 3 seconds.
4. WHEN the owl display ends, THE Corruption_Renderer SHALL display a FNAF-style static transition for a duration between 1 and 2 seconds.
5. WHEN the static transition ends, THE Game SHALL display the Menu within 500 ms.
6. WHEN the Game returns to the Menu after Game_Over, THE Progress_Store SHALL retain the highest unlocked Level, and the value displayed in the Menu SHALL equal the value held before the Game_Over.
7. WHILE the Jumpscare or the static transition is active, THE Quiz_Engine SHALL ignore all answer input and SHALL NOT change the Error_Counter or the score.
8. IF the jumpscare sound fails to load or play, THEN THE Game SHALL continue the visual Jumpscare and the static transition with the same durations and SHALL still return to the Menu.
9. WHILE the Jumpscare is displayed, THE Corruption_Renderer SHALL layer, from back to front, a Death_Screen background, the owl image from the Jumpscare_Reference, and a Static_Overlay whose noise and scanlines flicker over and through the owl, so that the owl appears to emerge from the static.
10. WHILE the Jumpscare is displayed, THE Corruption_Renderer SHALL scale the owl image to cover 100% of the visible game area while preserving its aspect ratio, without stretching or distortion.
11. IF the owl image fails to load, THEN THE Corruption_Renderer SHALL display the Death_Screen with the Static_Overlay for the same Jumpscare duration, play the static transition with the same duration, and THE Game SHALL still return to the Menu.
12. WHERE the player has enabled prefers-reduced-motion, THE Corruption_Renderer SHALL display the owl Jumpscare without the zoom-in animation and without flicker, and SHALL keep the same durations.

### Requirement 11: Text Corruption Logic

**User Story:** As a developer, I want deterministic and testable text corruption, so that question disorder can be tuned and verified.

#### Acceptance Criteria

1. WHEN a text string, a Corruption_State and an integer random seed are provided, THE Text_Corruptor SHALL return a corrupted string.
2. WHEN the same text, Corruption_State and seed are provided in separate calls, THE Text_Corruptor SHALL return a string identical, character for character, to the result of the first call.
3. WHILE the Corruption_State is Clean, Calm or Glitch, THE Text_Corruptor SHALL return the input text unchanged.
4. WHILE the Corruption_State is Distortion, THE Text_Corruptor SHALL corrupt at most 40 percent of the characters in the input text, where the number of corrupted characters is rounded down to a whole number and a character counts as corrupted if it differs from the character at the same position in the input text or was inserted or removed.
5. WHILE the Corruption_State is Last_Life, THE Text_Corruptor SHALL corrupt at least 40 percent and at most 70 percent of the characters in the input text, using the same definition of a corrupted character and the same rounding as criterion 4.
6. WHEN the Text_Corruptor corrupts a text string, THE Text_Corruptor SHALL leave the original input string unmodified, so that answer evaluation uses the original text and never the corrupted string.
7. IF the input text is an empty string, THEN THE Text_Corruptor SHALL return an empty string for every Corruption_State.
8. FOR ALL input strings, THE Text_Corruptor SHALL return a string whose length is no more than 20 percent of the input length plus 2 characters different from the input length.
9. IF the Corruption_State is not one of Clean, Calm, Glitch, Distortion or Last_Life, or the input text is null, THEN THE Text_Corruptor SHALL return an error indicating invalid input and SHALL NOT return a corrupted string.

### Requirement 12: Audio Manager

**User Story:** As a player, I want sound effects that match the mood, so that the audio adds to the experience.

#### Acceptance Criteria

1. THE Audio_Manager SHALL provide exactly eight distinct sounds: correct answer, incorrect answer, timer tick, level complete, heartbeat, whisper, scream and jumpscare.
2. IF the browser blocks audio playback before user interaction, THEN THE Audio_Manager SHALL defer playback and start audio within 500 milliseconds after the first player click or key press on the Menu.
3. IF an audio file fails to load, THEN THE Audio_Manager SHALL write one error entry to the console that names the failed sound, skip playback of that sound without interrupting the Run, and keep all other sounds playable.
4. WHEN a Run ends or the Menu is displayed, THE Audio_Manager SHALL stop all looping sounds within 200 milliseconds.
5. WHILE the mute toggle on the Menu is enabled, THE Audio_Manager SHALL produce zero audible output from all eight sounds, including sounds already playing when the toggle is enabled.
6. WHEN the player disables the mute toggle, THE Audio_Manager SHALL allow sounds triggered after that moment to play at normal volume.
7. THE Audio_Manager SHALL expose an interface that allows a test double to replace the Audio_Manager, so that tests can verify each of the eight sounds is requested without producing audible output.

### Requirement 13: Visual Design from Figma

**User Story:** As a designer, I want the UI to follow my Figma file, so that the game matches the intended costume progression.

#### Acceptance Criteria

1. WHEN the game build starts AND the Figma MCP is available, THE Game SHALL derive Design_Tokens (colors, typography, spacing and corner radii) from the Figma file at `https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween` within 30 seconds.
2. THE Game SHALL store all Design_Tokens in a single token file, and every style definition SHALL reference values from that file with zero hard-coded color, font or spacing values outside it.
3. THE Game SHALL render the Character with exactly one visual variant for each of Clean, Distortion and Last_Life.
4. WHEN the Character state is Calm, THE Game SHALL render the Clean variant without glitch animation.
5. WHEN the Character state is Glitch, THE Game SHALL render the Distortion variant with a looping glitch animation.
6. IF the Figma MCP is unavailable, does not respond within 30 seconds, or returns an error, THEN THE Game SHALL load a fallback token file with bright saturated colors and a rounded sans-serif typeface, SHALL keep any previously stored token file unchanged, and SHALL continue to start without displaying an error to the player. The Kiro_Config SHALL document the fallback.
7. WHERE the player has enabled the prefers-reduced-motion browser preference, THE Corruption_Renderer SHALL replace shake, flash and glitch animation effects with a static color change that has no motion and no flashing.
8. THE Corruption_Renderer SHALL limit full-screen flashing to no more than 3 flashes in any one-second period.

### Requirement 14: Kiro Steering Files

**User Story:** As a developer, I want steering files that record the project rules, so that Kiro follows them in every session.

#### Acceptance Criteria

1. THE Kiro_Config SHALL include at least one Markdown steering file in the `.kiro/steering/` directory, and every file named in criteria 2 to 6 SHALL be located in that directory.
2. THE Kiro_Config SHALL state in a steering file that the project participates in the Kiroween hackathon Costume Contest category, and that the four judged aspects are visual transformation, character progression, atmosphere and a theatrical finale.
3. THE Kiro_Config SHALL state in a steering file that 100% of code, code comments, documentation and UI text are written in English, that quiz content is bilingual by design (English Instruction_Text plus Spanish_Content), and that the only other exception is the non-Latin output of the Text_Corruptor.
4. THE Kiro_Config SHALL document in a steering file the Corruption_State for each error count from 1 to 5 (one entry per count, 5 entries in total), the Timer tension rules, and the question disorder rules, each with its trigger condition and observable effect.
5. THE Kiro_Config SHALL state in a steering file that, after each new iteration and before the iteration is marked complete, at least one test case is added for each new behavior and for each new error state introduced in that iteration.
6. THE Kiro_Config SHALL document in a steering file the Figma file URL (one absolute `https://` URL) and the rule that Design_Tokens are obtained through the Figma MCP and not hard-coded from other sources.
7. IF a steering file required by criteria 2 to 6 is missing from `.kiro/steering/` or lacks the content that criterion requires, THEN THE Kiro_Config SHALL be reported as non-compliant with this requirement, and the report SHALL identify each missing file or missing content item.
8. THE Kiro_Config SHALL include the steering file `.kiro/steering/docs-sync.md`, which states that a code change to a business rule, requirement, game name, level schema, command, UI behavior or language policy updates every affected markdown doc (`README.md`, spec `requirements.md`, `design.md` and `tasks.md`, and steering files) before the iteration is marked complete.
9. THE `.kiro/steering/docs-sync.md` file SHALL state that the product name is "doulingo.exe", that the identifier `corrupted-quiz-game` (spec folder and package name) may remain unchanged, and that, IF code and docs disagree, THEN the code behavior is checked first and either the docs are corrected or the discrepancy is reported to the user.
10. THE `.kiro/steering/docs-sync.md` file SHALL include a checklist covering name and branding, commands and ports, level schema and rules, Corruption_State numeric bounds, language policy, and Figma tokens and design reference.

### Requirement 15: Kiro Agent Hooks

**User Story:** As a developer, I want automated hooks, so that tests and consistency checks stay current.

#### Acceptance Criteria

1. WHEN a source file for a Corruption_State or a quiz iteration is saved, THE Kiro_Config hook in `.kiro/hooks/` SHALL send the agent a prompt to generate new test cases or update existing test cases for the saved file.
2. WHEN a spec file or a steering file is saved, THE Kiro_Config hook in `.kiro/hooks/` SHALL send the agent a prompt to review the saved file for three items: language-policy consistency (English code, comments, docs and UI text; bilingual quiz content), Costume Contest alignment and Corruption_State alignment.
3. WHEN a hook triggers, THE hook SHALL include in its output the path of each saved file that triggered it, listing up to 20 paths.
4. IF more than 20 files trigger a hook within a single save event, THEN THE hook SHALL list the first 20 paths and state the number of additional files not listed.
5. IF a hook fails to send the prompt to the agent, THEN THE hook SHALL display an error indication naming the hook and the triggering file, and THE saved file SHALL remain saved with its content unchanged.
6. THE hook SHALL NOT modify the saved file as part of triggering or sending its prompt.
7. WHEN a file under `src/` with the extension `.js`, `src/data/levels.json`, a `src/tokens/*.json` file, `package.json` or `index.html` is saved, THE Kiro_Config hook `sync-docs-on-code-change` SHALL send the agent a prompt to list the markdown docs that must be updated to stay consistent with the code and to update them following `.kiro/steering/docs-sync.md`.
8. WHEN `README.md`, a spec `requirements.md` or `design.md` file, or a steering file is saved, THE Kiro_Config hook `sync-code-on-doc-change` SHALL send the agent a prompt to verify that the code matches the rules stated in the saved file and to report each discrepancy without changing code or the saved file.

### Requirement 16: Automated Tests

**User Story:** As a developer, I want tests for behavior and error states, so that each iteration can be verified.

#### Acceptance Criteria

1. THE Test_Suite SHALL include at least one test for the State_Machine for each Error_Counter value 0, 1, 2, 3, 4 and 5, each asserting the resulting Corruption_State, and at least one test asserting that an Error_Counter value of -1 or 6 is rejected or clamped to the range 0 to 5 without changing the current Corruption_State.
2. THE Test_Suite SHALL include tests for the Text_Corruptor that assert: (a) two calls with the same input text, Corruption_State and seed return identical output, (b) the ratio of corrupted characters is within the bounds defined for each Corruption_State in the Text_Corruptor requirement, (c) an empty string (0 characters) input returns an empty string without error, and (d) the output length is within the length bounds defined in the Text_Corruptor requirement, including for a 1-character input and an input of the maximum supported length.
3. THE Test_Suite SHALL include tests for the Quiz_Engine that assert: (a) a correct answer is accepted and the Error_Counter is unchanged, (b) an incorrect answer increments the Error_Counter by exactly 1, (c) Timer expiration is treated as an incorrect answer and increments the Error_Counter by exactly 1, (d) answering the last Question of a Level with the Error_Counter below 5 marks the Level complete, and (e) a Question with a missing prompt, fewer than 2 answer options, or no correct answer is rejected with an error indication and is not presented to the player.
4. THE Test_Suite SHALL include tests for the Audio_Manager that use a test double in place of real audio output and assert: (a) for each Corruption_State, the Audio_Manager requests exactly the sounds defined for that state, and (b) IF a sound fails to load, THEN the Audio_Manager reports the load failure and continues without throwing an unhandled error.
5. THE Test_Suite SHALL include tests for the Progress_Store that assert: (a) completing a Level unlocks the next Level and the unlock persists after the Progress_Store is reloaded, (b) continue resumes at the last saved Level, and (c) restart clears saved progress so that only the first Level is unlocked.
6. THE Test_Suite SHALL include a test asserting that, WHEN a Run reaches an Error_Counter of 5, the Jumpscare is triggered exactly once and the game state becomes the Menu.
7. WHEN the Test_Suite is started with a single command, THE Test_Suite SHALL run all tests without manual input, report pass or fail for each individual test by name, report the total counts of passed and failed tests, and finish with a non-zero exit status IF at least one test fails.

### Requirement 17: Project Structure and Delivery Scope

**User Story:** As a hackathon participant, I want a focused project structure, so that a playable version is ready the same day.

#### Acceptance Criteria

1. THE Game SHALL run as a static web application, with no server-side code, in the latest stable release and the one previous major release of Chrome, Firefox, Safari and Edge on desktop, at viewport widths from 1024 to 3840 pixels.
2. WHEN the user runs the single documented start command from the project root on a machine with only the documented prerequisites installed, THE Game SHALL be reachable in a browser within 10 seconds and SHALL load to the Menu without console errors.
3. THE Game SHALL organize source code into exactly one separate module for each of the State_Machine, Quiz_Engine, Text_Corruptor, Audio_Manager, Corruption_Renderer, Progress_Store and level data, where no module contains the implementation of another module.
4. THE Game SHALL store Level data in files separate from logic code, so that a change to a Question text, its answer options, its correct answer or the Lesson_Length takes effect after a page reload with zero changes to logic code files.
5. IF Level data is missing a required field or contains a Lesson_Length that is not a positive integer, THEN THE Game SHALL refuse to start that Level, show an error message identifying the invalid Level and field, and return to the Menu with existing Progress_Store data unchanged.
6. THE Game SHALL provide a README in English that contains separate sections with the exact commands and prerequisites for running the Game, running the Test_Suite and editing Levels, and the editing section SHALL state that Levels contain Spanish learning content (English Instruction_Text plus Spanish_Content).
7. THE initial release SHALL include the Menu, Timer, quiz flow, Text_Corruptor, Audio_Manager, Corruption_States 1 to 5, the owl Jumpscare and the return to the Menu, with a Test_Suite that runs with a single command and reports zero failing tests.
8. WHILE the Corruption_State is Distortion or Last_Life, THE Text_Corruptor SHALL treat accented Spanish characters (ñ, á, é, í, ó, ú, ü, ¿, ¡) as single characters, so that character counts, corruption ratios and length bounds are computed per character and not per UTF-16 code unit or byte.

### Requirement 18: Figma-Driven Visual Identity

**User Story:** As a designer, I want the whole Game to follow the Figma_Reference, so that the bright "doulingo.exe" look is consistent on every screen and the corruption visibly degrades from it.

#### Acceptance Criteria

1. THE Menu SHALL follow the structure of the Figma_Reference: a header bar with a "MAIN MENU" button on the left and a "Sound: On" or "Sound: Off" toggle on the right, below it a two-column area with a left card holding the Wordmark, the Start button and the Restart button, and a right card with the eyebrow "LESSON PATH", the heading "Choose a level" and the Level_Path.
2. THE Menu SHALL display one Level_Path row for every Level, where the row of the highest unlocked Level is in the current state (light green fill, green border, yellow star badge, Level label and a right chevron), every lower unlocked Level row is in the unlocked state with the same styling, and every Level row above the highest unlocked Level is in the locked state (grey fill, lock badge, muted Level label and an uppercase "LOCKED" tag).
3. THE Menu SHALL display the Wordmark from a logo asset file in `assets/`, and THE Game SHALL set the page title to "doulingo.exe".
4. THE Game SHALL render the Start button, the Restart button, the quiz answer options, the Confirm and Continue controls and every Level_Path row as a Ledge_Button, with a rounded corner and a bottom edge darker than the fill.
5. THE Game SHALL obtain every color, typography, spacing, corner radius, border and shadow value of the Clean_Style from Design_Tokens extracted through the Figma MCP from the Figma_Reference, using the design context and the variable definitions of node `41:45`.
6. IF the variable definitions of the Figma_Reference are empty, THEN THE token-generation script SHALL derive the Design_Tokens from the design context of the Figma_Reference and write them to both `src/tokens/design-tokens.json` and `src/tokens/design-tokens.fallback.json`.
7. THE Game SHALL apply the same palette, typography, corner radii, card styles and Ledge_Button styles to the run screen, the question and option buttons, the feedback panel, the lives indicator, the progress bar, the Timer, the Level-complete screen, the Level-failed screen and the load-error message.
8. WHILE the Corruption_State is Glitch, Distortion or Last_Life, THE Corruption_Renderer SHALL produce the visual effects of that state by modifying the Clean_Style tokens, so that the Clean_Style is the baseline of every corrupted look.
9. THE Menu SHALL render in the Clean_Style regardless of the Corruption_State of the previous Run.
10. WHILE the viewport width is below 768 pixels, THE Menu SHALL stack the left card above the right card in a single column, with no horizontal scrolling at widths from 320 pixels.
11. THE Game SHALL use the font family seen in the Figma_Reference as the first entry of the font stack, followed by a system rounded sans-serif fallback, and SHALL load the font so that the Game starts and displays text with the fallback when the font file or network is unavailable.
12. THE Game SHALL write every UI label of the Clean_Style screens in English.
13. THE Game SHALL show a visible keyboard focus indicator on every interactive element, make every interactive element operable with the keyboard, and keep a text contrast ratio of at least 4.5:1 for normal text and 3:1 for large text in the Clean_Style.
14. WHERE the prefers-reduced-motion browser preference is enabled, THE Game SHALL replace the Ledge_Button press animation and other interface transitions with an instant, non-animated change.
