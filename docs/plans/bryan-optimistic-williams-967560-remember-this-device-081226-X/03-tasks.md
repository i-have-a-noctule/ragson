# Implementation Tasks

## Task Breakdown

### [Server session](04-implementation/01-server-session/spec.md)
- [x] 1. Add the setting.
- [x] 2. Carry the flag in the token.
- [x] 3. Thread the flag through the service.
- [x] 4. Renew only remembered sessions.
- [x] 5. Write a browser-session cookie.
- [x] 6. Expose the flag on the API.
- [x] **Commit.** `feat(auth): let sign-in choose a remembered or a browser session` ← after steps 1-6

### [Web sign-in](04-implementation/02-web-sign-in/spec.md)
- [x] 7. Regenerate the API types.
- [x] 8. Keep the days on sign-out.
- [x] 9. Add the checkbox to sign-in.
- [x] 10. Add the checkbox to setup.
- [x] **Commit.** `feat(web): add the remember this device checkbox to sign-in and setup` ← after steps 7-10

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.
