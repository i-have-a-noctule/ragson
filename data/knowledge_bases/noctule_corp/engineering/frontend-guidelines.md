---
type: guide
title: Frontend guidelines
description: React and TypeScript conventions for the planner web app, the Aerie design system, and Storybook requirements.
tags: [engineering, frontend, typescript]
status: stable
verified: [{by: human:paulina.witt, at: 2026-08-27T14:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Frontend guidelines

These rules cover `web/` in the monorepo, today the Pipistrelle dispatcher web app
(see the [monorepo layout](monorepo-layout.md)).

## Language and structure

- TypeScript in **strict mode**; `any` needs a comment explaining why, and is not allowed in new
  files.
- Components live in feature folders, not by type. A folder owns its component, its styles and its
  tests.
- Data fetching goes through the generated API clients, never hand-written fetch calls to the
  route plan API.

## Aerie

**Aerie** is the internal React design system. Use it for layout, colour, typography and form
controls before reaching for anything custom. New Aerie components need a proposal to the Platform
team and one more consuming team, so a component is not built for a single screen.

## Storybook

Every component exported from a shared folder needs at least one Storybook story, including an
empty-state and an error-state story. Reviewers check the stories, not screenshots pasted into the
ticket.

## Performance and accessibility

- Initial page load budget: **350 KB gzipped** for the planner board. Perch fails the build when a
  change pushes it over.
- The web app targets WCAG 2.1 AA: keyboard reachability on every dispatcher screen, and contrast
  checked with the Aerie tokens.

Backend conventions are in the [API error handling standard](api-error-handling-standard.md) and
the [API versioning policy](api-versioning-policy.md).
