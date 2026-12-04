# Figma Design Tokens

## Source

Figma file: https://www.figma.com/design/7JJpVbT05m1tO3JTepyONR/Kiroween

## Rules

- Design_Tokens (colors, typography, spacing, corner radii, character and state styles) are obtained **only through the Figma MCP** from the file above.
- Do not hard-code tokens from any other source.
- All tokens live in one file, `src/tokens/design-tokens.json`. Style definitions reference that file and contain no hard-coded color, font or spacing values.
- Tokens are generated at setup time by `scripts/generate-tokens.js`, not at player page load.
- The Menu (home screen) visual identity — the "doulingo.exe" wordmark, header, cards, Ledge_Button and Level_Path styles — comes from Figma node `41:45` (the 1438x689 desktop Menu frame). Use `get_design_context` and `get_variable_defs` on that node. This Clean_Style is the baseline for every other screen in the game; corruption effects modify it, they do not replace it with separately authored colors.
- If `get_variable_defs` on node `41:45` returns no variables, derive the Design_Tokens from `get_design_context` (and `get_screenshot` if needed) instead, and write the derived values into both `src/tokens/design-tokens.json` and `src/tokens/design-tokens.fallback.json`.

- The Jumpscare image (Game_Over) is the owl from Figma node `33:31` (900x600) in the same file. Export it through the Figma MCP to `assets/characters/owl-jumpscare.png`. It is a static asset, not a design token.

## Fallback behavior

The fallback applies if the Figma MCP is unavailable, does not respond within 30 seconds, or returns an error:

- The game loads `src/tokens/design-tokens.fallback.json`, which uses bright saturated colors and a rounded sans-serif typeface.
- Any previously stored `design-tokens.json` is left unchanged.
- The game starts normally and shows no error to the player.
