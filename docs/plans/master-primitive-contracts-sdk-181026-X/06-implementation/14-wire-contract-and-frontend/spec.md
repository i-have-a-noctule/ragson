# Wire Contract & Frontend Implementation

## Overview

Apply the HTTP-visible changes of modules 05–13 to `rag-frontend` (sibling repository `../rag-frontend`) so the UI renders identically on top of the new typed shapes. Trace step names did not change; only payload shapes did.

## Files to Modify/Create

Backend (verify, no new logic):
- `rag_server/api/rag/schemas.py` — `ExecuteQueryRequest` (module 08) is the body of the execute endpoint; batch/evaluation request bodies keep `providers`.

Frontend (`../rag-frontend`):
- `src/lib/schemas.ts` — chunk, usage, evaluation, index/knowledge-base types.
- `src/lib/providers/schemas.ts` — `CapabilityCheck` → `ConnectionCheck`; `RoleProvenance` → `ProviderProvenance` (`role: string`).
- `src/lib/infrastructure/schemas.ts` — status shape.
- `src/components/experiment/Pipelines.tsx` — read `signals.*` and `concept.*`.
- `src/lib/answerPrompt.ts` — read `concept.trust_tier` / `concept.status`.
- `src/lib/run/walkthrough.ts` — `signals.evidence_verdict`, `signals.graph_hops`.
- `src/lib/run/trace.ts` — trace-copy chunks carry the same shape as result chunks (`chunks_payload` now dumps `concept` + `signals`).
- `src/components/providers/ConnectionCard.tsx` — `check.check_name`.
- `src/components/infrastructure/InfrastructureConnectionCard.tsx` — latency from `status.checks[0]`.
- Any component reading `token_usage.llm_calls` (grep `llm_calls`).
- Update the header comment of `src/lib/schemas.ts` to point at the new backend paths (`packages/rag-sdk/src/rag_sdk/strategies/schemas.py`, `packages/rag-server/src/rag_server/application/jobs/schemas.py`).

## Implementation Guidelines

### Wire diff (backend → frontend)

| Area | Before | After |
|---|---|---|
| Retrieved chunk | `{chunk_id, knowledge_base_id, concept_path, title, heading_path, text, score, metadata: {...}}` | `{chunk_id, knowledge_base_id, concept_path, ordinal, heading_path, text, content_hash, concept: {title, concept_type, status, trust_tier, tags, source_ids, stale_after, is_stale}, score, signals: {retrieval_score, graph_hops, evidence_verdict, evidence_reason, ranking_fallback, found_by}}` |
| Metadata keys | `trust_tier`, `status`, `is_stale`, `title` | `concept.trust_tier`, `concept.status`, `concept.is_stale`, `concept.title` |
| Signals | `graph_hops`, `evidence_verdict`, `evidence_reason`, `rerank_fallback`, `touched_by`, `retrieval_score` | `signals.graph_hops`, `signals.evidence_verdict` (`"relevant" \| "irrelevant" \| "unjudged" \| null`), `signals.evidence_reason`, `signals.ranking_fallback`, `signals.found_by` (`"search" \| "read_concept" \| "follow_links" \| null`), `signals.retrieval_score` |
| Scores | vector cosine/L2 mix, RRF ~0.016, BM25 RRF, cross-encoder logits | every score in `[0, 1]` |
| Token usage | `llm_calls` | `model_calls` |
| Rerank trace detail | `{candidates, kept, scored_candidates, chunks, score_stats}` | adds `status`, `error` |
| Reranker names in traces | `provider_rerank`, `local_cross_encoder` | `provider`, `cross_encoder` |
| `AnswerEvaluation` | — | adds `metric_errors: Record<string, string>` |
| `providers_used[]` | `RoleProvenance` | same fields, `role: string` |
| Index / KB info | `last_ingested_at: string` (free text) | ISO datetime string or `null` (`datetime` serialization) |
| Ingestion report | `chunker: string`, `ingested_at: string` | `chunker: ChunkerName`, `ingested_at` ISO datetime, adds `rebuilt: boolean`, `usage: {prompt_tokens, completion_tokens, cost_usd}` |
| Provider status checks | `{capability, ok, latency_ms, error}` | `{check_name, ok, latency_ms, error}` |
| Infrastructure status | `{state, checked_at, latency_ms, error}` | `{state, checked_at, checks: [{check_name, ok, latency_ms, error}]}` |
| Execute request body | `{query, strategy, knowledge_base_ids, index_id, providers, parameters}` | unchanged (server `ExecuteQueryRequest`) |

### Frontend types

```ts
export type TrustTier = 'unverified' | 'machine-confirmed' | 'human-reviewed';
export type EvidenceVerdict = 'relevant' | 'irrelevant' | 'unjudged';
export type AgentToolName = 'search' | 'read_concept' | 'follow_links';

export interface ConceptAttributes {
	title: string | null;
	concept_type: string | null;
	status: string;
	trust_tier: TrustTier;
	tags: string[];
	source_ids: string[];
	stale_after: string | null;
	is_stale: boolean;
}

export interface ChunkSignals {
	retrieval_score: number | null;
	graph_hops: number | null;
	evidence_verdict: EvidenceVerdict | null;
	evidence_reason: string | null;
	ranking_fallback: boolean;
	found_by: AgentToolName | null;
}

export interface RetrievedChunk {
	chunk_id: string;
	knowledge_base_id: string;
	concept_path: string;
	ordinal: number;
	heading_path: string | null;
	text: string;
	content_hash: string;
	concept: ConceptAttributes;
	score: number;
	signals: ChunkSignals;
}

export interface TokenUsage {
	prompt_tokens: number;
	completion_tokens: number;
	model_calls: number;
	cost_usd?: number | null;
}
```

### Component changes

- `Pipelines.tsx:109-119`: `const { signals } = chunk; const hops = signals.graph_hops;` — `typeof ... === 'number'` checks become null checks (`hops !== null`); verdict tag renders when `signals.evidence_verdict !== null`; fallback tag when `signals.ranking_fallback`.
- `Pipelines.tsx:152-159`: tags read `chunk.concept.trust_tier`, `chunk.concept.status`, `chunk.concept.is_stale`; `hasTags` is always true now (trust/status always present) — keep the list but drop the `!== undefined` guards.
- `Pipelines.tsx:175`: `chunk.signals.evidence_reason ?? ''`.
- `Pipelines.tsx:382`: `chunk.signals.found_by ?? 'tool'`.
- `answerPrompt.ts:14-24`: `renderAsPythonFString` keeps mirroring the backend prompt (`trust={trust_tier} status={status}`); feed it `chunk.concept.trust_tier` / `chunk.concept.status`; the "missing → default" branch disappears because fields are required.
- `walkthrough.ts:353,385`: `chunk.signals.evidence_verdict`, `chunk.signals.graph_hops`.
- `trace.ts` `detailChunks(...)` parsers: trace payload chunks (`chunks_payload`) now include `concept` + `signals`; parse them with the same `RetrievedChunk` type (they are clipped copies). The comment at `trace.ts:258` describes a real precedence rule — keep it.
- Any score-threshold UI (grep `score >` / `score <` / `toFixed`) re-checked against the new `[0, 1]` scale; RRF scores displayed with 3 decimals today will now read 0–1 — keep formatting, values are simply larger.
- Follow the frontend's design-system rules (memory: custom class names must not collide with Tailwind v4 utilities) if any class is added; no new styling is expected.

## Dependencies

- Modules 05–13 complete (backend emits the new shape).

## Integration Notes

- Verification: `npm run typecheck` (or the frontend's equivalent script in `package.json`) passes; run backend + frontend locally (memory: Langfuse on 3001, `curl --noproxy localhost`) and execute each of the 7 strategies once from the UI to confirm walkthrough panels render (graph hops, verdict tags, fallback tag, agent tool provenance).
