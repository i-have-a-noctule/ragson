import hashlib
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

from ragson_sdk.authoring.asset_paths import asset_paths
from ragson_sdk.authoring.asset_writer import write_asset_bundle
from ragson_sdk.authoring.composers.agentic import AgenticComposer
from ragson_sdk.authoring.composers.hybrid_topic import HybridTopicComposer
from ragson_sdk.authoring.composers.semantic_topic import SemanticTopicComposer
from ragson_sdk.authoring.concept_typing import concept_type_of_file
from ragson_sdk.authoring.errors import AgentPlanError, EmptyCompositionError
from ragson_sdk.authoring.file_preparation import file_for_composition, files_for_composition
from ragson_sdk.authoring.schemas import (
    COMPOSITION_STEP_CATALOGUING,
    COMPOSITION_STEP_CLUSTERING,
    COMPOSITION_STEP_PLANNING_FOLDERS,
    AgentFileProposal,
    AgentFolderProposal,
    AgenticComposerConfig,
    BundleComposerName,
    BundleValidationRequest,
    ComposedLogEntry,
    CompositionRequest,
    CompositionResult,
    ConceptType,
    HybridTopicComposerConfig,
    TopicClusteringRequest,
    TopicDocument,
)
from ragson_sdk.authoring.slugs import slugify, unique_slugs
from ragson_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator
from ragson_sdk.integrations.scikit_learn.topic_clusterer import (
    ScikitLearnEmbeddingTopicClusterer,
    ScikitLearnTopicClusterer,
)
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource
from ragson_sdk.testing.authoring import FAKE_PLANNER_USAGE, FakeConceptPlanner, FakeTopicClusterer
from ragson_sdk.testing.embeddings import FakeEmbeddingModel

GENERATED_AT = datetime(2026, 10, 20, 9, 30, tzinfo=UTC)
SAME_TOPIC_IS_DUPLICATE = HybridTopicComposerConfig(duplicate_similarity=0.5)


def converted(
    file_name: str, markdown: str, document_format: DocumentFormat = DocumentFormat.MARKDOWN
) -> ConversionResult:
    blocks = blocks_from_markdown(markdown)
    return ConversionResult(
        document=SourceDocument(
            file_name=file_name,
            path=Path(file_name),
            format=document_format,
            sha256=hashlib.sha256(markdown.encode()).hexdigest(),
            size_bytes=len(markdown),
        ),
        status=ConversionStatus.CONVERTED,
        converter=DocumentConverterName.PASSTHROUGH,
        title=first_heading_title(blocks),
        blocks=blocks,
        markdown=markdown,
    )


def skipped_image(file_name: str) -> ConversionResult:
    return ConversionResult(
        document=SourceDocument(
            file_name=file_name,
            path=Path(file_name),
            format=DocumentFormat.IMAGE,
            sha256=f"image-{file_name}",
            size_bytes=1,
        ),
        status=ConversionStatus.SKIPPED,
        converter=DocumentConverterName.IMAGE_NOTICE,
        limitation=ConversionLimitation.IMAGE_TEXT_EXTRACTION_UNSUPPORTED,
    )


def paragraph(topic: str, sentences: int = 4) -> str:
    return " ".join(f"The {topic} rule number {n} applies to every team." for n in range(sentences))


def policy(topic: str, title: str | None = None) -> ConversionResult:
    return converted(
        f"{topic}.md",
        f"# {title or topic.title() + ' policy'}\n\n## Scope\n\n{paragraph(topic, 8)}\n\n"
        f"## Steps\n\n1. Open the {topic} form\n2. Fill it in\n3. Send it\n",
    )


def request_for(*conversions: ConversionResult, **overrides: object) -> CompositionRequest:
    return CompositionRequest(
        knowledge_base_id="handbook",
        title="Handbook",
        files=files_for_composition(conversions),
        generated_at=GENERATED_AT,
        **overrides,  # pyright: ignore[reportArgumentType]
    )


def written_bundle(
    composition: CompositionResult, conversions: list[ConversionResult], tmp_path: Path
) -> Path:
    originals_directory = tmp_path / "originals"
    originals_directory.mkdir()
    conversion_of = {conversion.document.file_name: conversion for conversion in conversions}
    originals: dict[str, Path] = {}
    parses: dict[str, str] = {}
    for entry in composition.bundle.assets:
        conversion = conversion_of[entry.source_file_name]
        original = originals_directory / entry.source_file_name
        original.write_text(conversion.markdown or "binary", encoding="utf-8")
        originals[entry.path] = original
        if conversion.markdown:
            parses[entry.path] = conversion.markdown
    bundle_root = tmp_path / "bundle"
    write_asset_bundle(
        composition.bundle,
        bundle_root,
        originals=originals,
        parses=parses,
        generated_at=GENERATED_AT,
        composer=composition.composer,
    )
    return bundle_root


def assert_bundle_is_valid(
    composition: CompositionResult, conversions: list[ConversionResult], tmp_path: Path
) -> None:
    bundle_root = written_bundle(composition, conversions, tmp_path)
    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )
    assert validation.findings == ()
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="handbook", root=bundle_root)
    )
    assert sorted(concept.asset_path or "" for concept in bundle.concepts) == sorted(
        entry.path for entry in composition.bundle.assets
    )


def test_ordered_steps_make_a_guide_and_a_spreadsheet_a_reference():
    install = file_for_composition(
        converted("install.md", "# How it works\n\n1. Download it\n2. Run it\n3. Check it\n")
    )
    sheet = file_for_composition(
        converted(
            "budget.xlsx", "| Team | Cost |\n| --- | --- |\n| Ops | 4 |\n", DocumentFormat.XLSX
        )
    )
    assert concept_type_of_file(install, "How it works") is ConceptType.GUIDE
    assert concept_type_of_file(sheet, "Budget") is ConceptType.REFERENCE


def test_slugs_are_ascii_unique_and_avoid_reserved_names():
    assert slugify("Política de Vacaciones 2026!") == "politica-de-vacaciones-2026"
    assert slugify("¿?") == "untitled"
    assert unique_slugs(["Index", "Leave", "leave"], reserved=frozenset({"index"})) == (
        "index-2",
        "leave",
        "leave-2",
    )


def test_asset_paths_keep_each_file_name_and_number_the_clashes():
    assert asset_paths({"a.pdf": "hr", "A.pdf": "hr", "b.pdf": ""}) == {
        "a.pdf": "hr/a.pdf",
        "A.pdf": "hr/A-2.pdf",
        "b.pdf": "b.pdf",
    }
    assert asset_paths({"index.md": "", "notes.md": "", "notes.md.md": ""}) == {
        "index.md": "index-2.md",
        "notes.md": "notes.md",
        "notes.md.md": "notes.md-2.md",
    }


async def test_few_files_stay_flat_and_composition_is_deterministic():
    conversions = [policy("leave"), policy("travel"), skipped_image("scan.png")]
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())

    first = await composer.compose(request_for(*conversions))
    second = await composer.compose(request_for(*reversed(conversions)))

    assert first == second
    assert first.layout == "flat"
    assert [entry.path for entry in first.bundle.assets] == ["leave.md", "scan.png", "travel.md"]
    scan = next(entry for entry in first.bundle.assets if entry.path == "scan.png")
    assert scan.parsed is False
    assert scan.description == "The file scan.png."
    assert "scan.png: kept without a text preview" in first.bundle.log[0].lines[1]


def topic_files() -> list[ConversionResult]:
    return [
        policy(f"{topic}-{letter}", f"{topic.title()} {letter}")
        for topic in ("leave", "travel")
        for letter in ("a", "b", "c")
    ]


async def test_topic_clusters_place_whole_files_and_link_related_files():
    composition = await HybridTopicComposer(clusterer=FakeTopicClusterer()).compose(
        request_for(*topic_files(), skipped_image("leave-a.png"), skipped_image("photo.png"))
    )

    assets = {entry.path: entry for entry in composition.bundle.assets}
    assert composition.layout == "topic_clusters"
    assert set(assets) == {
        "leave/leave-a.md",
        "leave/leave-b.md",
        "leave/leave-c.md",
        "leave/leave-a.png",
        "travel/travel-a.md",
        "travel/travel-b.md",
        "travel/travel-c.md",
        "photo.png",
    }
    assert assets["leave/leave-a.md"].related == ("leave/leave-b.md", "leave/leave-c.md")
    assert assets["leave/leave-a.md"].tags == ("leave",)
    assert [folder.directory for folder in composition.bundle.folders] == ["leave", "travel"]
    assert composition.duplicates == ()


async def test_near_duplicates_are_reported_and_both_files_are_kept():
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer(), config=SAME_TOPIC_IS_DUPLICATE)

    composition = await composer.compose(
        request_for(policy("handbook", "Handbook 2026"), policy("handbook-old", "Handbook 2025"))
    )

    assert [entry.path for entry in composition.bundle.assets] == [
        "handbook-old.md",
        "handbook.md",
    ]
    (pair,) = composition.duplicates
    assert (pair.kept, pair.duplicate, pair.similarity) == ("handbook-old.md", "handbook.md", 0.5)
    assert all(entry.related == () for entry in composition.bundle.assets)


async def test_previous_log_entries_are_kept_newest_first():
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())
    earlier = ComposedLogEntry(day=date(2026, 9, 1), lines=("Generated earlier.",))
    composition = await composer.compose(request_for(policy("a"), previous_log=(earlier,)))
    assert [entry.day for entry in composition.bundle.log] == [GENERATED_AT.date(), earlier.day]


async def test_an_empty_request_cannot_be_composed():
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())
    with pytest.raises(EmptyCompositionError):
        await composer.compose(request_for())


async def test_images_alone_compose_a_flat_bundle():
    composition = await HybridTopicComposer(clusterer=FakeTopicClusterer()).compose(
        request_for(skipped_image("scan.png"), skipped_image("chart.png"))
    )
    assert composition.layout == "flat"
    assert [entry.parsed for entry in composition.bundle.assets] == [False, False]


async def test_written_bundle_passes_okf_schema_and_loads(tmp_path):
    conversions = [policy("leave"), policy("travel"), policy("security"), skipped_image("a.png")]
    composition = await HybridTopicComposer(clusterer=ScikitLearnTopicClusterer()).compose(
        request_for(*conversions)
    )
    assert_bundle_is_valid(composition, conversions, tmp_path)


async def test_control_characters_in_titles_keep_the_frontmatter_valid(tmp_path):
    conversions = [converted("soft.md", f"# Line\x0bbreak\n\n{paragraph('soft')}")]
    composition = await HybridTopicComposer(clusterer=FakeTopicClusterer()).compose(
        request_for(*conversions)
    )
    bundle_root = written_bundle(composition, conversions, tmp_path)
    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )
    assert validation.is_conformant


async def test_scikit_learn_clusterer_honours_the_contract():
    documents = tuple(
        TopicDocument(key=f"{n:04d}", title=title, text=text)
        for n, (title, text) in enumerate(
            [
                ("Annual leave", "vacation days holidays leave request approval"),
                ("Sick leave", "sick days leave doctor note approval"),
                ("Laptop security", "password encryption laptop badge phishing"),
                ("Badge security", "badge access password phishing doors"),
            ]
        )
    )
    clustering = await ScikitLearnTopicClusterer().cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.9, top_terms=3)
    )
    assert clustering.labels == (0, 0, 1, 1)
    assert all(clustering.similarities[n][n] == 1.0 for n in range(len(documents)))
    assert "leave" in clustering.cluster_terms[0]
    assert clustering.silhouette is not None


async def test_scikit_learn_clusterer_survives_an_empty_vocabulary():
    documents = (
        TopicDocument(key="0", title="the", text="and of"),
        TopicDocument(key="1", title="a", text="to 12"),
    )
    clustering = await ScikitLearnTopicClusterer().cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.9, top_terms=3)
    )
    assert clustering.labels == (0, 0)
    assert clustering.silhouette is None


async def test_numeric_tables_still_cluster_when_every_term_is_common():
    documents = tuple(
        TopicDocument(key=f"{n:04d}", title="Readings", text=f"| value | {n} |") for n in range(12)
    )
    clustering = await ScikitLearnTopicClusterer().cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.85, top_terms=3)
    )
    assert len(clustering.labels) == len(documents)


async def test_semantic_topic_composer_clusters_on_embeddings(tmp_path):
    clusterer = ScikitLearnEmbeddingTopicClusterer(embedding_model=FakeEmbeddingModel())
    conversions = [policy("leave"), policy("travel"), policy("security")]

    composition = await SemanticTopicComposer(clusterer=clusterer).compose(
        request_for(*conversions)
    )

    assert composition.composer is BundleComposerName.SEMANTIC_TOPIC
    assert composition.bundle.log[0].lines[0].startswith("Organised by semantic_topic")
    assert_bundle_is_valid(composition, conversions, tmp_path)


async def test_embedding_clusterer_honours_the_contract():
    documents = tuple(
        TopicDocument(key=f"k{n}", title=title, text=f"{title} {paragraph(title)}")
        for n, title in enumerate(["leave", "leave days", "laptop", "laptop setup"])
    )
    clusterer = ScikitLearnEmbeddingTopicClusterer(embedding_model=FakeEmbeddingModel())

    clustering = await clusterer.cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.65, top_terms=2)
    )

    assert len(clustering.labels) == len(documents)
    assert all(row[position] == 1.0 for position, row in enumerate(clustering.similarities))


AGENT_FOLDERS = (
    AgentFolderProposal(
        id="f1", title="Leave", description="Time off.", intro="Rules for time off."
    ),
    AgentFolderProposal(id="f2", title="Travel", description="Business trips."),
    AgentFolderProposal(id="f1", title="Duplicate id", description="Ignored."),
)


def file_proposals(*entries: dict[str, object]) -> tuple[AgentFileProposal, ...]:
    return tuple(AgentFileProposal.model_validate(entry) for entry in entries)


async def test_agentic_composer_files_whole_files_into_the_agent_folders(tmp_path):
    planner = FakeConceptPlanner(
        folders=AGENT_FOLDERS,
        files=file_proposals(
            {
                "id": "d1",
                "folder": "f1",
                "title": "Leave policy",
                "description": "Who can take leave.",
                "tags": ["Leave", "leave", " HR "],
                "type": "guide",
                "summary": "  Leave is   twenty days.  ",
                "related": ["d3", "d1", "d99"],
                "extra": "ignored",
            },
            {"id": "d2", "folder": "f1", "title": "Scan", "summary": "Invented facts."},
            {"id": "d3", "folder": "f2", "title": "Travel policy", "type": "bogus"},
        ),
    )
    conversions = [policy("leave"), policy("travel"), skipped_image("scan.png")]
    updates: list[ProgressUpdate] = []

    composition = await AgenticComposer(planner=planner).compose(
        request_for(*conversions), progress=updates.append
    )

    assets = {entry.path: entry for entry in composition.bundle.assets}
    assert set(assets) == {"leave/leave.md", "leave/scan.png", "travel/travel.md"}
    leave = assets["leave/leave.md"]
    assert (leave.title, leave.description) == ("Leave policy", "Who can take leave.")
    assert leave.tags == ("leave", "hr")
    assert leave.summary == "Leave is twenty days."
    assert leave.related == ("travel/travel.md",)
    assert leave.concept_type is ConceptType.GUIDE
    assert assets["travel/travel.md"].concept_type is ConceptType.GUIDE
    assert assets["leave/scan.png"].summary is None
    assert [(folder.directory, folder.intro) for folder in composition.bundle.folders] == [
        ("leave", "Rules for time off."),
        ("travel", "Business trips."),
    ]
    assert composition.layout == "agent_folders"
    assert composition.usage == FAKE_PLANNER_USAGE.plus(FAKE_PLANNER_USAGE)
    assert [len(request.files) for request in planner.folder_requests] == [3]
    assert updates == [
        ProgressUpdate(step=COMPOSITION_STEP_PLANNING_FOLDERS, done=0, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_CATALOGUING, done=1, total=1),
    ]
    assert_bundle_is_valid(composition, conversions, tmp_path)


async def test_agentic_composer_cuts_each_excerpt_and_reports_one_step_per_batch():
    planner = FakeConceptPlanner(folders=AGENT_FOLDERS, files=())
    config = AgenticComposerConfig(files_per_batch=1, batch_excerpt_characters=50)
    updates: list[ProgressUpdate] = []

    await AgenticComposer(planner=planner, config=config).compose(
        request_for(policy("leave"), policy("travel")), progress=updates.append
    )

    cataloguing = [update for update in updates if update.step == COMPOSITION_STEP_CATALOGUING]
    assert [(update.done, update.total) for update in cataloguing] == [(1, 2), (2, 2)]
    assert all(
        len(file.excerpt) <= config.batch_excerpt_characters
        for request in planner.catalogue_requests
        for file in request.files
    )


async def test_agentic_composer_reports_duplicates_and_keeps_unplaced_files():
    planner = FakeConceptPlanner(
        folders=AGENT_FOLDERS,
        files=file_proposals(
            {"id": "d1", "folder": "f1", "title": "Old leave", "duplicate_of": "d2"},
            {"id": "d2", "folder": "f1", "title": "Leave policy"},
            {"id": "d3", "folder": "missing", "title": "Travel policy", "duplicate_of": "d2"},
        ),
    )

    composition = await AgenticComposer(planner=planner).compose(
        request_for(policy("leave"), policy("travel"), policy("leave-old"))
    )

    paths = sorted(entry.path for entry in composition.bundle.assets)
    assert paths == ["leave/leave-old.md", "leave/leave.md", "other/travel.md"]
    assert [(pair.kept, pair.duplicate) for pair in composition.duplicates] == [
        ("leave/leave.md", "leave/leave-old.md"),
        ("leave/leave.md", "other/travel.md"),
    ]


async def test_agentic_composer_fails_when_the_planner_proposes_no_usable_folder():
    composer = AgenticComposer(planner=FakeConceptPlanner(folders=(), files=()))
    with pytest.raises(AgentPlanError, match="plan the folders"):
        await composer.compose(request_for(policy("leave")))


async def test_hybrid_composer_reports_the_clustering_step():
    updates: list[ProgressUpdate] = []

    await HybridTopicComposer(clusterer=FakeTopicClusterer()).compose(
        request_for(policy("leave"), policy("travel")), progress=updates.append
    )

    assert updates == [
        ProgressUpdate(step=COMPOSITION_STEP_CLUSTERING, done=0, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_CLUSTERING, done=1, total=1),
    ]
