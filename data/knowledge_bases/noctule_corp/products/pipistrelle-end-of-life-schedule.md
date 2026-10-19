---
type: concept
title: Pipistrelle end-of-life schedule
description: Retirement dates for the Windows desktop planner v1 and the migration path to the dispatcher web app.
tags: [product, routing, lifecycle]
status: stable
verified: [{by: human:noor.haddad, at: 2026-10-01T09:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# Pipistrelle end-of-life schedule

The Windows desktop planner v1 retires on **31 December 2026**. All planning moves to the
[dispatcher web app](pipistrelle-dispatcher-web-app.md).

| Date | Milestone |
|---|---|
| 30 June 2026 | Last feature release of the desktop planner (v1.9.4) |
| 30 September 2026 | New-customer downloads stop; existing installs keep working |
| 30 November 2026 | Migration webinars, three sessions, CET afternoons |
| 31 December 2026 | End of life. The app checks the licence server on launch and stops solving |
| 31 January 2027 | Licence server switched off; local plan archives stop opening |

## Support after end of life

- No bug fixes, security patches or traffic packs after 31 December 2026.
- Tickets about the desktop planner are answered with a pointer to this page and the web app
  documentation, under the standard [support tiers](../customers/support-tiers-and-sla.md).
- The historical notes on v1 are kept, unreviewed, in
  [Pipistrelle desktop v1](deprecated-pipistrelle-desktop-v1.md).

## Migration path

1. Export stops and vehicles from the desktop planner to CSV and import them with the
   [data migration guide](../customers/data-migration-guide.md).
2. Map planner user accounts to Roost logins; the web app has no local users.
3. Recurring plan templates are rebuilt in the web app plan board; they cannot be imported.
4. Accounts with Premium onboarding (€3,500, see
   [pricing](../customers/product-pricing-plans.md)) get a dedicated implementation engineer
   for the 6-week migration.

Reasons for the retirement: v1 requires Windows 7 SP1, has no temperature-compliance checks,
and its traffic packs update at most every 30 days.
