---
type: guide
title: New service checklist
description: The steps to register a new service, from catalog entry to first production traffic.
tags: [engineering, services, process]
status: stable
verified: [{by: human:felix.arnarson, at: 2026-08-31T10:00:00Z}]
stale_after: 2027-03-31
generated: {by: process:noctule-kb-seed, at: 2026-10-15T09:00:00Z}
---

# New service checklist

A service may not receive production traffic until every line below is done. The release manager
checks the list during the [release train](adr-0011-release-train.md).

1. **Catalog entry.** Add the service to the [service catalog](service-catalog.md) with owner
   team, language and a note on what it does.
2. **On-call channel.** Create `#oncall-<name>` and add the team to the
   [on-call rotation](../operations/on-call-night-watch.md). A service without an on-call channel
   stays in staging.
3. **Dashboard and SLOs.** One dashboard named after the service, with the objectives from
   [observability and SLOs](observability-and-slos.md) on it.
4. **Runbook.** A runbook page in `operations/` covering restart, rollback and the two most likely
   failures. Write it while building, not after.
5. **ADR if needed.** If the service introduces a new data store, a new external dependency or a
   new Quill topic domain, write an ADR like [ADR-0009](adr-0009-quill-schema-registry.md).
6. **Threat model.** One page per [security engineering practices](security-engineering-practices.md),
   linked from the catalog entry.
7. **Secrets.** All credentials in the KMS; nothing in the repo, per
   [secrets management](secrets-management.md).
8. **Quill topics.** Any topic the service produces or consumes is registered in the schema
   registry and listed in the [Quill topic catalog](quill-topic-catalog.md).
9. **Roost and Burrow.** Service account with scoped tokens, humans reachable only through
   [Burrow](../policies/zero-trust-access-burrow.md) with MFA.

After the first production deploy, the owning team adds the service to the quarterly access review
scope. The checklist takes about a week of calendar time if the on-call rotation is new; that time
is part of the project plan, not an afterthought.
