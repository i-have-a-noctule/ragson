# Bundle-Authoring Agent Implementation

## Overview

Replace the "agentic" organiser's hand-rolled JSON prompting with a Pydantic AI `ConceptPlanner` implementation in `rag_server/agents/bundle_authoring/`. `AgenticComposer` (SDK) keeps segmentation, deduplication, titles, paths and assembly.

## Files to Modify/Create

- `apps/server/src/rag_server/agents/bundle_authoring/__init__.py` (new): exports `AgentConceptPlanner`.
- `apps/server/src/rag_server/agents/bundle_authoring/prompts.py` (new): `FolderPlanPrompt(Prompt)` and `ConceptCataloguePrompt(Prompt)`. Move the instruction text from `rag_sdk/authoring/prompts.py`, dropping the "return a JSON array" output-format paragraphs (the output tool's schema replaces them). Use `name = PromptName.AUTHORING_FOLDER_PLAN` / `PromptName.AUTHORING_CONCEPT_PLAN`.
- `apps/server/src/rag_server/agents/bundle_authoring/agents.py` (new): `folder_plan_agent(model, *, output_retries)` and `concept_catalogue_agent(model, *, output_retries)`.
- `apps/server/src/rag_server/agents/bundle_authoring/planner.py` (new): `AgentConceptPlanner(ConceptPlanner)`.
- `apps/server/src/rag_server/application/knowledge_base_drafts/factory.py:40-43`: `AgenticComposer(planner=AgentConceptPlanner(language_model=models.language_model, settings=settings, tracing=tracing), tracing=tracing)`. `build_bundle_composer` gains a `settings: Settings` keyword, which callers pass.
- `apps/server/src/rag_server/application/knowledge_base_drafts/organisers.py` `_organiser_info`: for `AGENTIC`, when `tool_calling_support(...) is False`, return `available=False` with `unavailable_reason=f"{model} cannot call tools. Pick another language model in Models."`.
- `apps/server/tests/test_bundle_authoring_agent.py` (new).

## Implementation Guidelines

```python
class FolderPlanOutput(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]

class ConceptCatalogueOutput(FrozenModel):
    concepts: tuple[AgentConceptProposal, ...]

class AgentConceptPlanner(ConceptPlanner):
    name = ConceptPlannerName.AGENT

    def __init__(self, *, language_model: LanguageModel, settings: Settings, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._settings = settings
        self._folder_prompt = FolderPlanPrompt()
        self._catalogue_prompt = ConceptCataloguePrompt()

    @override
    def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        model = LanguageModelAgentModel(language_model=self._language_model, prompt_name=self._folder_prompt.name)
        agent = folder_plan_agent(model, output_retries=self._settings.agent_output_retries)
        result = agent.run_sync(
            self._folder_prompt.generate(request),          # full rendered prompt as the user message
            usage_limits=UsageLimits(request_limit=self._settings.agent_request_limit),
        )
        return FolderPlan(folders=result.output.folders, usage=model.usage)

    @override
    def _catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue: ...  # same pattern
```

- Keep the existing defensive cleaning in `AgenticComposer` (`_unique_folders`, the `_concept_type` fallback, in-batch filtering). Agent output is still model output.
- `AgentFolderProposal` / `AgentConceptProposal` keep `extra="ignore"`. The `concept_type` alias `"type"` stays; the tool schema shows `type`.
- `run_sync` runs inside the `asyncio.to_thread(compose_bundle)` worker. Cover this in the test by calling `compose_bundle` through `asyncio.to_thread` (see risks).

`tool_calling_support` (defined in module 06's `model_listing.py`; implement it before this module):
`tool_calling_support(provider_type: ProviderType, model: str) -> bool | None`. It looks up `litellm.model_cost` with each `_routing_prefixes(spec, ProviderCapability.LLM)` prefix + model, then the bare model, and returns the first boolean `supports_function_calling`, else None. Callers get `provider_type` from the connection behind `ResolvedRoleKey.connection_id` (the connections service the resolver already holds).

## Dependencies

- Module 01 (`ConceptPlanner`, request/result DTOs).
- Module 02 (adapter).
- Module 03 (layer and settings).

## Integration Notes

- The wizard is unchanged: same card, same `BundleComposerName.AGENTIC`, same `DraftOrganiser.language_model`.
- Trace names are unchanged (`authoring.folder_plan`, `authoring.concept_plan`). New spans: `authoring.plan_folders` and `authoring.catalogue` from the port base.
- **Tests:**
  - `FakeLanguageModel.tool_script` with `final_result` tool calls returns a folder plan, then two catalogue batches. Assert the bundle concepts, folder titles and summed usage.
  - A tool-less model makes the organiser unavailable.
  - Update `test_knowledge_base_drafts.py::test_semantic_and_agentic_organisers_build_reviewable_drafts` so its fake model scripts tool calls instead of JSON text.
