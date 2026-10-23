# Dataset-Generation Agent Implementation

## Overview

`rag_server/agents/dataset_generation/` turns a `KnowledgeBundle` into a dataset that separates RAG architectures. The steps are: profile (code), plan (agent + tools), sample seeds (code), write cases (agent, per batch), evidence check (code), top-up. It returns `GenerationOutput`; persistence happens in module 06.

## Files to Modify/Create

- `apps/server/src/rag_server/agents/dataset_generation/__init__.py`: exports `generate_dataset`, `GenerationInput`, `GenerationOutput`.
- `schemas.py`: `GeneratedCase`, `EvidenceQuote`, `KnowledgeBaseProfile`, `FolderProfile`, `GenerationInput`, `GenerationOutput`, `PlannerOutput`, `CaseBatchOutput`, the `GENERATION_STEP_*` constants and `UNANSWERABLE_EXPECTED_ANSWER`. Re-export `QueryType` / `QueryTypeQuota` / `TestPlan` from `rag_server.infrastructure.app_database.schemas`.
- `profiling.py`: `knowledge_base_profile(bundle: KnowledgeBundle, *, today: date) -> KnowledgeBaseProfile`.
- `quotas.py`: `normalised_quotas(plan: TestPlan, profile, case_count) -> tuple[QueryTypeQuota, ...]` and `supported_query_types(profile) -> frozenset[QueryType]`.
- `sampling.py`: `seed_sets(quota, bundle, *, batch_size, rng) -> list[SeedSet]`, where `SeedSet(query_type, concepts: tuple[ConceptDoc, ...], near_topics: tuple[str, ...])`.
- `evidence.py`: `evidence_failure(case: GeneratedCase, concepts_by_path: Mapping[str, ConceptDoc]) -> str | None`.
- `prompts.py`: `TestPlanPrompt`, `CaseWritingPrompt`, plus new `PromptName.DATASET_TEST_PLAN = "dataset.test_plan"` and `PromptName.DATASET_CASE_WRITING = "dataset.case_writing"` in `rag_sdk/prompts/schemas.py`.
- `tools.py`: `PlanningDeps(bundle, concept_characters)` and the tools `list_concepts(folder: str | None, concept_type: str | None)`, `read_concept(path)` and `linked_concepts(path)`.
- `agents.py`: `test_plan_agent(model, *, output_retries) -> Agent[PlanningDeps, PlannerOutput]` with the tools registered; `case_writing_agent(model, *, output_retries) -> Agent[None, CaseBatchOutput]`.
- `pipeline.py`: `async def generate_dataset(input: GenerationInput, *, language_model: LanguageModel, settings: Settings, progress: ProgressListener) -> GenerationOutput`.
- Tests: `apps/server/tests/agents/test_dataset_generation_{profiling,quotas,sampling,evidence,pipeline}.py`.

## Implementation Guidelines

### Taxonomy (written into `TestPlanPrompt`; each type names what it stresses)

| QueryType | Case shape | Separates |
|---|---|---|
| `single_hop_fact` | one fact from one concept | baseline for every strategy |
| `exact_term` | asks with an exact code, ID, name or number from the text | BM25/hybrid vs dense |
| `paraphrase` | same fact asked with different vocabulary than the source | dense / query expansion vs BM25 |
| `multi_hop` | needs two linked concepts (from `bundle.links`) | knowledge graph, agentic, multi-query |
| `comparative` | compares or combines two concepts in the same folder | multi-query, reranking |
| `abstract` | summary-level question answered by a whole concept | chunking size, parent-document |
| `trust_trap` | a deprecated, stale or unverified concept conflicts with a current one; the expected answer follows the current one | concept filters, trust tiers |
| `unanswerable` | near-miss topic the knowledge base does not cover; `expected_source_paths=()`, answer = `UNANSWERABLE_EXPECTED_ANSWER` | refusal behaviour |

### Writing rules (in `CaseWritingPrompt`)

- Questions are standalone. They never say "according to the document", "the passage" or "the context".
- Vary persona (new hire, manager, expert), style (search-like vs chat) and length.
- `paraphrase` must avoid the source's key terms; `exact_term` must include them.
- Answers are short and atomic (≤2 sentences).
- Each non-unanswerable case cites `expected_source_paths` and gives ≥1 verbatim `evidence` quote per path.
- Write in the language of the knowledge base content.

### Profile

`knowledge_base_profile` counts `concept_type`, `status`, `trust_tier`, stale concepts (`stale_after < today`), links and the top 15 tags. Folders are the first path segment, each with `concept_count` and up to 5 `sample_titles`. There is no body text, so the planner prompt stays small for 250+ concepts.

### Supported types and quotas

- `multi_hop` requires `profile.link_count > 0`.
- `trust_trap` requires deprecated + stale + unverified counts > 0 **and** at least one current concept sharing a folder.
- `comparative` requires a folder with ≥2 concepts.
- The rest are always supported.

`normalised_quotas`:

1. Drop unsupported types.
2. Clamp counts to ≥0.
3. Set `unanswerable = max(planned, ceil(0.1 * case_count))`.
4. Scale the others by largest remainder so the total equals `case_count`.
5. If the planner returned all zeros, use an even split over the supported types.

### Pipeline (orientative)

```python
async def generate_dataset(input, *, language_model, settings, progress) -> GenerationOutput:
    progress(ProgressUpdate(step=GENERATION_STEP_READING, done=1, total=1))
    profile = knowledge_base_profile(input.bundle, today=date.today())
    usage = ModelUsage()

    progress(ProgressUpdate(step=GENERATION_STEP_PLANNING, done=0, total=1))
    plan_model = LanguageModelAgentModel(language_model=language_model, prompt_name=PromptName.DATASET_TEST_PLAN)
    planned = await test_plan_agent(plan_model, output_retries=settings.agent_output_retries).run(
        TestPlanPrompt().generate(TestPlanPromptRequest(profile=profile, case_count=input.case_count)),
        deps=PlanningDeps(bundle=input.bundle, concept_characters=settings.dataset_generation_concept_characters),
        usage_limits=UsageLimits(request_limit=settings.agent_request_limit),
    )
    usage = usage.plus(plan_model.usage)
    quotas = normalised_quotas(planned.output.plan, profile, input.case_count)
    plan = planned.output.plan.model_copy(update={"quotas": quotas})

    rng = random.Random(input.random_seed)
    concepts_by_path = {c.path: c for c in input.bundle.concepts}
    kept: list[GeneratedCase] = []; dropped = 0
    for round_number in range(1 + settings.dataset_generation_top_up_rounds):
        missing = _missing_per_type(quotas, kept)
        if not missing: break
        for quota in missing:                         # quota.count = how many still needed
            for seeds in seed_sets(quota, input.bundle, batch_size=settings.dataset_generation_batch_size, rng=rng):
                writer_model = LanguageModelAgentModel(language_model=language_model, prompt_name=PromptName.DATASET_CASE_WRITING)
                batch = await case_writing_agent(writer_model, output_retries=settings.agent_output_retries).run(
                    CaseWritingPrompt().generate(CaseWritingPromptRequest(seeds=..., wanted=len(...))),
                    usage_limits=UsageLimits(request_limit=settings.agent_request_limit),
                )
                usage = usage.plus(writer_model.usage)
                for case in batch.output.cases:
                    if case.query_type is quota.query_type and evidence_failure(case, concepts_by_path) is None and len(kept_of_type) < quota.count:
                        kept.append(case)
                    else:
                        dropped += 1
                progress(ProgressUpdate(step=GENERATION_STEP_WRITING, done=len(kept), total=input.case_count))
    if not kept:
        raise NoUsableCasesError(...)
    return GenerationOutput(plan=plan, cases=tuple(kept), cases_dropped=dropped, usage=usage)
```

### Evidence check (`evidence_failure`)

`_normalise` lowercases (`casefold`), collapses whitespace and unifies quotes and dashes. It returns a reason string or None.

- **`unanswerable`:** fail if `expected_source_paths` or `evidence` is not empty. Overwrite `expected_answer` with the constant before the check.
- **Otherwise fail when:**
  - a path is not in the bundle;
  - a path has no quote;
  - a quote's `concept_path` is not among `expected_source_paths`;
  - `_normalise(quote) not in _normalise(concept.body)`.
- **`multi_hop` / `comparative`:** fail when there are fewer than 2 distinct paths.
- **`trust_trap`:** fail when no cited path is a current (`status != deprecated`, not stale) concept.

### Sampling

- Seeded `random.Random`, so the same knowledge base and seed give the same seeds.
- Concepts are stratified across folders (round-robin over folders).
- `multi_hop` seeds are link pairs `(source, target)` from `bundle.links`.
- `comparative` seeds are two concepts from the same folder.
- `trust_trap` seeds are a deprecated/stale/unverified concept + a current sibling sharing tags or folder.
- `unanswerable` seeds give the writer only `near_topics` (titles of 3 random concepts) and no bodies.
- Seed bodies are truncated to `dataset_generation_concept_characters`.

### Tools (planner only)

- `list_concepts` returns ≤60 rows `{path, title, type, status, trust_tier, tags}`.
- `read_concept` returns the title + truncated body, or `ModelRetry("unknown path")`.
- `linked_concepts` returns the link targets of a path.

## Dependencies

- Modules 02 and 03.
- `rag_sdk.knowledge.schemas` (`KnowledgeBundle`, `ConceptDoc`).
- Settings fields from module 03.

## Integration Notes

- **Called only by** `application/dataset_generation/service.py` (module 06), which loads the bundle with `load_knowledge_base_bundle` and resolves `language_model`.
- **Output mapping to dataset cases (module 06):** `case_id = f"{kb_id}-{index:03d}"`, `question`, `expected_answer`, `category = case.query_type.value`, `expected_source_paths`.
- **Tests:**
  - **profile:** counts on a tiny bundle fixture.
  - **quotas:** no links → no multi_hop; the sum equals `case_count`; unanswerable ≥10%.
  - **sampling:** deterministic for a fixed seed; multi_hop seeds are linked.
  - **evidence:** whitespace/case-insensitive match; missing quote; unknown path; unanswerable with paths fails.
  - **pipeline:** `FakeLanguageModel.tool_script` scripts one planner `final_result` and writer batches, including one bad-evidence case. Assert the kept count, dropped count, top-up and that progress ends at `writing done == case_count`.
