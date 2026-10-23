# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| The adapter depends on Pydantic AI's `Model` API (message parts, `ModelRequestParameters`), which changes across releases | high | Pin the exact version. Keep all mapping in `integrations/pydantic_ai/messages.py`. Adapter tests run against the pinned version and fail loudly on upgrade. |
| A model ignores `tool_choice="required"` or returns malformed tool args | med | Pydantic AI output validation retries (`output_retries=Settings.agent_output_retries`). `MalformedToolArgumentsError` from litellm becomes a `RetryPromptPart` via `ModelRetry`. The run is capped by `UsageLimits(request_limit)`. |
| `agent.run_sync` inside the `to_thread` compose worker (no running loop in that thread) | med | Pydantic AI creates a loop for `run_sync` in non-async threads. Cover it with a test that runs `compose_bundle` through `asyncio.to_thread`. If it fails, the planner calls `asyncio.run(agent.run(...))`. |
| Same-model bias: the generator model also judges the answers | med | Show the generation model in the dataset summary. The experiment form warns when `judge_llm` equals the generation model (UI hint only). |
| Evidence check passes paraphrased-but-wrong answers (it only checks quotes exist) | med | Accepted per the user's choice. Quotes must be ≥12 characters and every expected path needs at least one quote. Answers stay short. The editor lets users fix cases. |
| Large KB (noctule: 253 concepts, ~100k tokens) blows the planner context | med | The planner sees only the profile (counts, folders, sample titles) and pulls detail through `list_concepts` / `read_concept` (bodies truncated to `dataset_generation_concept_characters`). Writers get only seed bodies. |
| SQLite CHECK change needs a table rebuild with FKs from `dataset_cases` / `dataset_knowledge_bases` | high | Use the SQLite 12-step procedure: `PRAGMA foreign_keys=OFF` outside the transaction, create `datasets_new`, copy, drop, rename, `PRAGMA foreign_key_check`, re-enable. Make it idempotent by detecting `'generated'` in `sqlite_master.sql`. Test it against a fixture DB created with the old DDL. |
| Batched embed+upsert means a failure mid-build leaves a partially upserted collection | low | No manifest is written on failure, so the next build's chunk diff re-embeds what's missing. Same outcome as today's failure, but now partial. |
| Progress updates written from worker threads while FastAPI serialises the object | low | Only whole-object assignment of frozen `ProgressUpdate` (atomic under the GIL), as in the download registry. No in-place list mutation. |
| `supports_function_calling` unknown for `openai_compatible` / `ollama` models | low | `None` counts as allowed. Only an explicit `False` blocks. |

## Integration Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Renaming `FolderPlanPromptRequest` / `ConceptPlanPromptRequest` and removing SDK authoring prompts breaks imports | med | Grep and update every reference. The prompts move to `rag_server/agents/bundle_authoring/prompts.py`. `PromptName.AUTHORING_*` values stay, so trace names don't change. |
| `BundleComposer._compose` signature change breaks SDK users | low | The SDK isn't published yet. All three composers are updated in the same change. |
| Removing client-side JSON import changes error messages | low | The server returns the row/field in a 422 `detail`, which `api-error.ts` already surfaces. |
| Legacy multi-KB datasets under the single-KB UI | med | Show "kb_a +N" in lists. The editor select defaults to the first id and saving sends `[chosen]`, with a visible note that saving keeps only one. Experiments are unchanged (membership check). |
| Single-KB UI vs. the KB page checkbox grid | low | The grid is replaced by a read-only list with links. |
| `JobRegistry` extension: `_tracked_job_id` isinstance switch | low | Add a `DatasetGeneration` branch. Generation jobs share the 50-finished eviction policy. |

## Edge Cases Identified

- **KB with no links:** `multi_hop` quota → 0, redistributed to `single_hop_fact` / `comparative`.
- **KB with no deprecated, stale or unverified concepts:** `trust_trap` → 0.
- **KB with a single folder:** `comparative` still allowed if the folder has ≥2 concepts; otherwise → 0.
- **Very small KB** (fewer concepts than `case_count`): seeds repeat with distinct question angles. The target is capped at `min(case_count, concept_count * 3)`.
- **The planner returns quotas that don't sum to the target:** code normalises them (largest remainder) and enforces `unanswerable ≥ ceil(10%)`.
- **All cases of a batch fail the evidence check:** top-up up to `dataset_generation_top_up_rounds` (2). If still short, the dataset is saved with fewer cases and `cases_dropped` is reported (not a failure). Zero kept cases → job FAILED with a clear error.
- **Provider auth error mid-run:** `ProviderAuthenticationError` propagates and the job is FAILED with the message. It is never swallowed.
- **Server restart during generation:** the in-memory job is lost and nothing is saved (same as experiments). The UI's 404 shows "This generation is no longer running".
- **CSV:**
  - empty file, header-only file, duplicate `case_id` (existing validator → 422);
  - a `category` longer than 80 characters (422 with row);
  - a path column with spaces around `|` (trimmed);
  - Windows line endings.
- **JSON upload with `knowledge_base_ids`:** the form's KB overrides the file's ids.
- **Index rebuild with zero changed chunks:** the embedding step reports `0/0`. The bar shows complete for that step.
- **Reduced motion:** messages don't rotate. The bar has no animated fill, but values still update.
