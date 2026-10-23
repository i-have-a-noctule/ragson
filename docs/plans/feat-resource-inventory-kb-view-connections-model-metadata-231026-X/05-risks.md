# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Artificial Analysis terms: storing or redistributing AA data breaches §2.3–2.5. | High | AA values only come live from OpenRouter, only in memory, always with "Source: Artificial Analysis (artificialanalysis.ai)". The refresh script never writes LLM data. |
| OpenRouter's terms for re-displaying its `benchmarks` field are not verified. | Med | The app is self-hosted and shows the data to its own operator; attribution is shown. Flag for the user before any public deployment. |
| The OpenRouter catalog is unreachable (offline, rate limited). | Low | The cache keeps the last good copy and retries after 5 min. Without it, LLM options show "—" and listing never fails. |
| OpenRouter picks an AA reasoning-effort variant per model that may not match the provider default (e.g. GPT-5 at 23). | Med | The label says "Artificial Analysis Intelligence Index" and the tooltip names the source. The value is not re-weighted. |
| Snapshot goes stale (MTEB, JevBench). | Low | Every value carries `retrieved_on`. `make refresh-model-benchmarks` regenerates it. |
| Hardware estimates are wrong for long contexts (bge-m3 at 8k tokens, Qwen3 at 32k). | Med | Labelled "estimated". The assumption (batch 32 × 512 tokens, fp32) is stated in the dialog tooltip. GPU is recommended at 300M parameters or more. |
| Boot connection tests spend provider quota or slow startup. | Low | One tiny probe per capability, sequential, in the background. It skips `builtin:local` and can be turned off with `test_connections_on_startup`. |
| Boot tests hit real providers in tests or smoke runs (litellm loads the root `.env`). | Med | `conftest` sets `test_connections_on_startup=False` and `fetch_live_model_benchmarks=False`. |
| `BundleBrowser` extraction regresses the draft review preview. | Med | `DraftPreview` keeps its query and layout labels and only delegates the rendering. Check the review step in the preview. |

## Integration Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The wire contract changes break the pre-push check (`make check-api-contract`). | Med | Regenerate `schema.gen.ts` and `openapi.json` after modules 01 and 06, and commit both. |
| Importing `bundle_import` from `knowledge_bases` creates a cycle. | Low | Verified: `bundle_import.py` imports only `knowledge_base_drafts.{errors,schemas,storage}` and `config`. Run `lint-imports`. |
| The Datasets screen grows long with the grouping section. | Low | The section sits below the dataset list. Make it collapsible later only if needed. |
| ID matching misses (Bedrock / Azure ids, renamed MTEB models such as `mongodb/voyage-3.5`). | Low | Show "—". Curated alias tables live in the refresh script and `openrouter_creator`. |
| `typesafe/jev-1.14` has no JevBench score yet. | Low | Shows "—" and is never aliased to 1.13. A future refresh picks it up. |
| `ResourceInventory` API change affects both pages at once. | Low | All new props are optional, and both pages are updated in the same module. |

## Edge Cases Identified

- **View on a knowledge base with 0 documents:** the View action is hidden. A knowledge base whose files were removed from disk returns 404, and the drawer shows an Alert with Retry.
- **Path traversal in `/files/{path}`:** guarded with `resolve()` + `is_relative_to` and served only for `.md`.
- **Adding documents to an existing knowledge base:** Source readiness does not require a name.
- **Disabled primary while busy:** the busy label wins and no readiness hint is shown.
- **Connection types that can be added several times** (`openai_compatible`): they stay in the form Select with a "· connected" suffix. The "Available" group lists only types with no connection.
- **Read-only mode (no admin token):** the Add button and available items are disabled, with `READ_ONLY_REASON` as the title.
- **Prices:** a free model (input 0, no output) shows "Free". Per-query rerank pricing beats per-token. OpenRouter dynamic pricing (`"-1"`) is treated as unknown.
- **Custom Hugging Face models without safetensors metadata:** `hardware=None`, shown as "—".
