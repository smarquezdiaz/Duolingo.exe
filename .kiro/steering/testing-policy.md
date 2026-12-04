# Testing Policy

After each new iteration, and before the iteration is marked complete, add at least one test case for:

- each new behavior introduced in that iteration, and
- each new error state (Corruption_State) introduced in that iteration.

Rules:

- Check existing tests first and extend them instead of duplicating coverage.
- Run `npm test` and confirm it passes before marking the iteration complete.
- Property-based tests use fast-check, live in `tests/property/pNN-<name>.test.js`, and run at least 100 times.
- Tests use real logic. Audio is replaced only through the Audio_Manager test double.
- Test names and comments are in English.
