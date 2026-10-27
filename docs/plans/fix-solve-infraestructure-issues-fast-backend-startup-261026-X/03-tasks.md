# Implementation Tasks

## Task Breakdown

### [Deferred vendor imports](04-implementation/01-deferred-vendor-imports/spec.md)
- [x] Defer the sentence-transformers integrations in `ProviderFactory`
- [x] Defer the lettucedetect integration in `get_hallucination_detector`
- [x] Confirm that `import rag_server.main` loads no torch

### [Ingestion fingerprint](04-implementation/02-ingestion-fingerprint/spec.md)
- [x] Add the chunking algorithm version
- [x] Add the fingerprint fields to the manifest and the report
- [x] Add the fingerprint function
- [x] Return early when the fingerprint matches
- [x] Store the fingerprint with the manifest

### [Graph hash check and Neo4j index](04-implementation/03-graph-hash-check/spec.md)
- [x] Add the `concept_hashes` operation to `GraphStore`
- [x] Implement it in Neo4j and in the fake
- [x] Create the Neo4j index once
- [x] Sync the graph in the early-return path only when hashes differ

### [Background bootstrap](04-implementation/04-background-bootstrap/spec.md)
- [x] Add the sync state type and the stop error
- [x] Add the bootstrap tracker
- [x] Pass a progress listener through the bootstrap
- [x] Run the bootstrap as a background task
- [x] Stop the bootstrap before the clients close

### [Sync status in health, rail and console](04-implementation/05-sync-status/spec.md)
- [x] Add `knowledge_bases` to `HealthStatus`
- [x] Regenerate the wire types
- [x] Describe the syncing state in the health model
- [x] Poll health while the sync runs
- [x] Animate the rail dot while syncing
- [x] Print the sync state in `dev-check.sh`

## Task Order

```mermaid
flowchart LR
    M1[1 Deferred imports]
    M2[2 Ingestion fingerprint] --> M3[3 Graph hash check]
    M4[4 Background bootstrap] --> M5[5 Sync status]
```

Modules 1, 2 and 4 are independent. Module 3 edits the early-return path of module 2. Module 5 reads the tracker of module 4.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
