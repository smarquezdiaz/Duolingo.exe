# Corruption States

The Error_Counter counts wrong answers and Timer expirations in the current Run (0 to 5). The State_Machine derives the Corruption_State from it: 0 Clean, 1 Calm, 2 Glitch, 3 Distortion, 4 Last_Life, 5 Game_Over. A Run reset returns to Clean.

## Entries per error count

### 1 error: Calm
- **Trigger**: Error_Counter changes from 0 to 1.
- **Observable effect**: The standard error sound plays once. Visuals stay in the Clean style and the Character uses the Clean variant. No corruption effects. The player suspects nothing.

### 2 errors: Glitch
- **Trigger**: Error_Counter becomes 2.
- **Observable effect**: The error message appears in a different layout (offset of at least 8 px, rotation of at least 2 degrees, or changed element order). The Character glitches or shakes for 200-500 ms every 3-6 s (randomized). The background flashes red for 100-300 ms every 4-8 s (randomized). Question text and audio are unchanged. Reduced-motion users get a static color change instead.

### 3 errors: Distortion
- **Trigger**: Error_Counter becomes 3.
- **Observable effect**: The Character uses a deformed variant (scale or skew of 5%-15%). The background is red-dominant (red at least 1.5 times green and blue) with a Static_Overlay at 10%-25% opacity. Good-feedback sounds are pitched down 2-4 semitones or distorted. A heartbeat loops at 80-100 BPM. Question prompts have 20%-40% of letters scrambled or replaced with illegible glyphs. Answer options change in at most 20% of letters.

### 4 errors: Last_Life
- **Trigger**: Error_Counter becomes 4.
- **Observable effect**: The Character uses a fully deformed uncanny variant. The background is darker red than Distortion, the Static_Overlay is more opaque, and the shake is continuous. The heartbeat is louder and faster than in Distortion. Question text, options and interface labels are heavily replaced with non-Latin characters, with length preserved. A random whisper, scream or foreign-language clip plays every 8-15 s, never overlapping. The lives indicator shows 1 of 5.

### 5 errors: Game_Over
- **Trigger**: Error_Counter becomes 5.
- **Observable effect**: The Timer stops and the owl jumpscare (the owl image from Figma node `33:31`, blended with the Static_Overlay over a dark death screen) covers the full game area within 300 ms for 1.5-3 s. If the owl image fails to load, the dark death screen with static is shown for the same duration. The heartbeat and whispers stop, and the jumpscare sound plays. A FNAF-style static transition follows for 1-2 s, then the Menu appears within 500 ms. Input is ignored during the sequence and saved progress is unchanged.

## Timer tension rules

| Trigger | Observable effect |
|---|---|
| Question displayed | Countdown starts from the Level's Timer_Duration, shown as whole seconds (rounded up) and a bar from 100% to 0% |
| Remaining time is 5 s or less and above 0 | Warning style, plus one tick sound per second from 5 down to 1 |
| Corruption_State is Distortion or Last_Life | Countdown text and bar in red, pulsing once per second |
| Timer reaches 0 | The Question counts as incorrect, the Error_Counter increases by exactly 1, and submission is disabled |
| Answer submitted | Timer stops and keeps its value |
| Tab loses focus | Timer pauses, and resumes on focus unless it is at 0 or already answered |

Levels get harder over time: later Levels have a shorter or equal Timer_Duration.

## Question disorder rules

Text corruption is deterministic: the same text, state and integer seed always give the same output. The original string is never modified, and answers are always evaluated against the original text.

| Corruption_State | Rule |
|---|---|
| Clean, Calm, Glitch | Text unchanged |
| Distortion | At most 40% of characters corrupted (rounded down) by scrambling or illegible glyphs |
| Last_Life | At least 40% and at most 70% of characters replaced with non-Latin letters or symbols, length preserved exactly |

- Empty string returns an empty string in every state.
- Output length differs from input length by no more than 20% of the input length plus 2 characters.
- An invalid state or null text is an error, and no corrupted string is returned.

### Decision: Last_Life bound (40%-70%)

Requirement 9.4 says 20%-40% and Requirement 11.5 says 40%-70% for Last_Life. These conflict. **Decision: use 40%-70% from Requirement 11.5** as the numeric contract. Requirement 9.4 still applies for non-Latin substitution and exact length preservation. This is pending confirmation at requirements review.
