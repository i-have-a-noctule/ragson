import asyncio
import hashlib
from datetime import UTC, datetime
from pathlib import Path

import pytest

from ragson_sdk.authoring.composers.agentic import AgenticComposer
from ragson_sdk.authoring.errors import AgentPlanError
from ragson_sdk.authoring.file_preparation import files_for_composition
from ragson_sdk.authoring.schemas import (
    AgenticComposerConfig,
    BundleComposerName,
    CompositionRequest,
    CompositionResult,
)
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from ragson_sdk.conversion.schemas import (
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.language_models.schemas import CompletionResult, ToolCall
from ragson_sdk.testing.language_models import FAKE_USAGE, FakeLanguageModel
from ragson_server.agents.bundle_authoring.planner import AgentConceptPlanner
from ragson_server.application.knowledge_base_drafts.organisers import OrganiserModelResolver
from ragson_server.application.providers.errors import ModelCannotCallToolsError
from ragson_server.application.providers.model_listing import tool_calling_support
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.infrastructure.catalogs.schemas import ProviderType
from tests.conftest import build_harness

OUTPUT_TOOL = "final_result"
TWO_FILES_PER_BATCH = AgenticComposerConfig(files_per_batch=2)


def converted(topic: str) -> ConversionResult:
    sentences = " ".join(f"The {topic} rule {n} applies to every team." for n in range(8))
    markdown = f"# {topic.title()} policy\n\n## Scope\n\n{sentences}\n\n## Steps\n\n{sentences}\n"
    blocks = blocks_from_markdown(markdown)
    return ConversionResult(
        document=SourceDocument(
            file_name=f"{topic}.md",
            path=Path(f"{topic}.md"),
            format=DocumentFormat.MARKDOWN,
            sha256=hashlib.sha256(markdown.encode()).hexdigest(),
            size_bytes=len(markdown),
        ),
        status=ConversionStatus.CONVERTED,
        converter=DocumentConverterName.PASSTHROUGH,
        title=first_heading_title(blocks),
        blocks=blocks,
        markdown=markdown,
    )


def composition_request() -> CompositionRequest:
    return CompositionRequest(
        knowledge_base_id="handbook",
        title="Handbook",
        files=files_for_composition(
            (converted("leave"), converted("sick-leave"), converted("travel"))
        ),
        generated_at=datetime(2026, 10, 22, tzinfo=UTC),
    )


def output_call(arguments: JsonObject) -> CompletionResult:
    return CompletionResult(
        content=None,
        tool_calls=(ToolCall(call_id="out", name=OUTPUT_TOOL, arguments=arguments),),
        usage=FAKE_USAGE,
    )


def scripted_language_model() -> FakeLanguageModel:
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        output_call(
            {
                "folders": [
                    {"id": "f1", "title": "Leave", "description": "Time off."},
                    {"id": "f2", "title": "Travel", "description": "Trips."},
                ]
            }
        ),
        output_call(
            {
                "files": [
                    {
                        "id": "d1",
                        "folder": "f1",
                        "title": "Leave policy",
                        "type": "guide",
                        "summary": "Leave rules for every team.",
                        "related": ["d2"],
                    },
                    {"id": "d2", "folder": "f1", "title": "Sick leave policy"},
                ]
            }
        ),
        output_call(
            {"files": [{"id": "d3", "folder": "f2", "title": "Travel policy", "related": ["d1"]}]}
        ),
    ]
    return language_model


def agentic_composer(language_model: FakeLanguageModel, tmp_path: Path) -> AgenticComposer:
    settings = build_harness(tmp_path / "knowledge_bases").settings
    planner = AgentConceptPlanner(language_model=language_model, settings=settings)
    return AgenticComposer(planner=planner, config=TWO_FILES_PER_BATCH)


def compose_in_worker_thread(composer: AgenticComposer) -> CompositionResult:
    return asyncio.run(asyncio.to_thread(composer.compose, composition_request()))


def test_agent_planner_plans_folders_then_catalogues_each_batch(tmp_path):
    language_model = scripted_language_model()

    composition = compose_in_worker_thread(agentic_composer(language_model, tmp_path))

    assets = {entry.path: entry for entry in composition.bundle.assets}
    assert sorted(assets) == ["leave/leave.md", "leave/sick-leave.md", "travel/travel.md"]
    assert assets["leave/leave.md"].summary == "Leave rules for every team."
    assert assets["leave/leave.md"].related == ("leave/sick-leave.md",)
    assert assets["travel/travel.md"].related == ("leave/leave.md",)
    assert composition.usage == FAKE_USAGE.plus(FAKE_USAGE).plus(FAKE_USAGE)
    assert [request.prompt_name for request in language_model.requests] == [
        "authoring.folder_plan",
        "authoring.file_catalogue",
        "authoring.file_catalogue",
    ]
    assert all(request.tool_choice == "required" for request in language_model.requests)


def test_agent_planner_turns_an_exhausted_run_into_a_plan_error(tmp_path):
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        CompletionResult(content="no tool call", usage=FAKE_USAGE) for _ in range(10)
    ]

    with pytest.raises(AgentPlanError, match="plan the folders"):
        compose_in_worker_thread(agentic_composer(language_model, tmp_path))


class ToolLessResolver:
    def resolve_embedding(self, selection):
        return ResolvedRoleKey(connection_id="local", revision=1, model=selection.model)

    def resolve_tool_calling_language_model(self, selection):
        raise ModelCannotCallToolsError(model="text-only-model")


def test_a_model_that_cannot_call_tools_makes_the_agentic_organiser_unavailable(tmp_path):
    organisers = OrganiserModelResolver(
        resolver=ToolLessResolver(),  # pyright: ignore[reportArgumentType]
        factory=None,  # pyright: ignore[reportArgumentType]
        settings=build_harness(tmp_path / "knowledge_bases").settings,
    )

    agentic = next(
        organiser
        for organiser in organisers.organisers()
        if organiser.composer is BundleComposerName.AGENTIC
    )

    assert agentic.available is False
    assert agentic.unavailable_reason is not None
    assert "text-only-model cannot call tools" in agentic.unavailable_reason


def test_tool_calling_support_reads_the_litellm_catalog(mocker):
    mocker.patch(
        "litellm.model_cost",
        {
            "openrouter/vendor/text-only": {"supports_function_calling": False},
            "openrouter/vendor/tool-user": {"supports_function_calling": True},
        },
    )

    assert tool_calling_support(ProviderType.OPENROUTER, "vendor/text-only") is False
    assert tool_calling_support(ProviderType.OPENROUTER, "vendor/tool-user") is True
    assert tool_calling_support(ProviderType.OPENROUTER, "vendor/unknown") is None
