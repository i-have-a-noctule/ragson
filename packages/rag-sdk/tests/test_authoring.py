import hashlib
from datetime import UTC, date, datetime
from pathlib import Path

import pytest

from rag_sdk.authoring.composers.agentic import AgenticComposer
from rag_sdk.authoring.composers.hybrid_topic import HybridTopicComposer
from rag_sdk.authoring.composers.semantic_topic import SemanticTopicComposer
from rag_sdk.authoring.concept_typing import concept_type_of
from rag_sdk.authoring.errors import (
    AgentPlanError,
    BundleOutputExistsError,
    NoConvertibleDocumentsError,
)
from rag_sdk.authoring.okf_writer import write_okf_bundle
from rag_sdk.authoring.schemas import (
    COMPOSITION_STEP_ASSEMBLING,
    COMPOSITION_STEP_CATALOGUING,
    COMPOSITION_STEP_CLUSTERING,
    COMPOSITION_STEP_PLANNING_FOLDERS,
    COMPOSITION_STEP_SEGMENTING,
    AgentConceptProposal,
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
from rag_sdk.authoring.segmentation import qualify_titles, segment_document
from rag_sdk.authoring.slugs import slugify, unique_slugs
from rag_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from rag_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator
from rag_sdk.integrations.scikit_learn.topic_clusterer import (
    ScikitLearnEmbeddingTopicClusterer,
    ScikitLearnTopicClusterer,
)
from rag_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from rag_sdk.knowledge.schemas import KnowledgeBaseSource
from rag_sdk.testing.authoring import FAKE_PLANNER_USAGE, FakeConceptPlanner, FakeTopicClusterer
from rag_sdk.testing.embeddings import FakeEmbeddingModel

GENERATED_AT = datetime(2026, 10, 20, 9, 30, tzinfo=UTC)
SMALL_UNITS = HybridTopicComposerConfig(
    max_unit_characters=500, min_unit_characters=40, max_table_rows_per_unit=5
)


def converted(file_name: str, markdown: str) -> ConversionResult:
    blocks = blocks_from_markdown(markdown)
    return ConversionResult(
        document=SourceDocument(
            file_name=file_name,
            path=Path(file_name),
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


def skipped_image(file_name: str) -> ConversionResult:
    return ConversionResult(
        document=SourceDocument(
            file_name=file_name,
            path=Path(file_name),
            format=DocumentFormat.IMAGE,
            sha256="image",
            size_bytes=1,
        ),
        status=ConversionStatus.SKIPPED,
        converter=DocumentConverterName.IMAGE_NOTICE,
        limitation=ConversionLimitation.IMAGE_TEXT_EXTRACTION_UNSUPPORTED,
    )


def paragraph(topic: str, sentences: int = 4) -> str:
    return " ".join(f"The {topic} rule number {n} applies to every team." for n in range(sentences))


def request_for(*documents: ConversionResult, **overrides: object) -> CompositionRequest:
    return CompositionRequest(
        knowledge_base_id="handbook",
        title="Handbook",
        documents=documents,
        generated_at=GENERATED_AT,
        **overrides,  # pyright: ignore[reportArgumentType]
    )


def test_documents_without_headings_are_split_into_titled_parts():
    text = "\n\n".join(paragraph(f"topic{n}", 2) for n in range(12))
    units = segment_document(converted("plain_notes.md", text), SMALL_UNITS)
    assert len(units) > 1
    assert units[0].title == "Plain notes (part 1)"
    assert all(unit.characters <= SMALL_UNITS.max_unit_characters + 200 for unit in units)
    assert len({unit.key for unit in units}) == len(units)


def test_large_tables_are_split_by_rows_with_the_header_repeated():
    rows = "".join(f"| item {n} |  |\n" for n in range(12))
    markdown = f"# Prices\n\n## Catalogue\n\n|  | Cost |\n| --- | --- |\n{rows}"
    units = segment_document(converted("prices.md", markdown), SMALL_UNITS)
    tables = [block.table for unit in units for block in unit.blocks if block.table is not None]
    assert len(tables) == 3
    assert all(table.header == ("Column 1", "Cost") for table in tables)
    assert all(len(table.rows) <= SMALL_UNITS.max_table_rows_per_unit for table in tables)
    assert concept_type_of(units[0]) is ConceptType.REFERENCE


def test_small_sections_merge_into_a_sibling_and_generic_titles_are_qualified():
    markdown = (
        "# Guide\n\n## Introduction\n\nShort.\n\n"
        f"## Setup\n\n{paragraph('setup', 8)}\n\n## Usage\n\n{paragraph('usage', 8)}\n"
    )
    config = HybridTopicComposerConfig(max_unit_characters=500, min_unit_characters=100)
    units = qualify_titles(segment_document(converted("guide.md", markdown), config))
    assert [unit.title for unit in units] == ["Guide: Introduction", "Usage"]
    merged_headings = [block.text for block in units[0].blocks if block.kind == "heading"]
    assert merged_headings == ["Setup"]


def test_ordered_steps_make_a_guide():
    markdown = "# How it works\n\n## Install\n\n1. Download it\n2. Run it\n3. Check it\n"
    units = segment_document(converted("install.md", markdown), SMALL_UNITS)
    assert concept_type_of(units[0]) is ConceptType.GUIDE


def test_slugs_are_ascii_unique_and_avoid_reserved_names():
    assert slugify("Política de Vacaciones 2026!") == "politica-de-vacaciones-2026"
    assert slugify("¿?") == "untitled"
    assert unique_slugs(["Index", "Leave", "leave"], reserved=frozenset({"index"})) == (
        "index-2",
        "leave",
        "leave-2",
    )


def test_composer_falls_back_to_heading_tree_and_is_deterministic():
    handbook = converted(
        "handbook.md",
        f"# Handbook\n\n## Leave\n\n{paragraph('leave', 8)}\n\n"
        f"## Expenses\n\n{paragraph('expense', 8)}\n",
    )
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer(), config=SMALL_UNITS)
    request = request_for(handbook, skipped_image("scan.png"))

    composition = composer.compose(request)

    assert composition == composer.compose(request)
    assert composition.layout == "heading_tree"
    assert [concept.path for concept in composition.bundle.concepts] == ["expenses.md", "leave.md"]
    leave = composition.bundle.concepts[1]
    assert leave.sources[0].resource == "upload://handbook/handbook.md"
    assert "[^src-1]: handbook.md" in leave.body
    log = composition.bundle.log[0]
    assert log.day == GENERATED_AT.date()
    assert any("scan.png" in line and "OCR" in line for line in log.lines)


def test_composer_builds_topic_folders_and_related_links():
    documents = [
        converted(
            f"{topic}.md",
            f"# {topic.title()} manual\n\n"
            + "\n\n".join(
                f"## {topic.title()} chapter {n}\n\n{paragraph(f'{topic}{n}')}" for n in range(3)
            ),
        )
        for topic in ("leave", "security")
    ]
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer(), config=SMALL_UNITS)

    composition = composer.compose(request_for(*documents))

    assert composition.layout == "topic_clusters"
    assert composition.folders == 2
    folders = {concept.path.split("/")[0] for concept in composition.bundle.concepts}
    assert folders == {"leave", "security"}
    assert any("## Related" in concept.body for concept in composition.bundle.concepts)
    root_index = next(index for index in composition.bundle.indexes if index.directory == "")
    assert [entry.link for entry in root_index.entries] == ["leave/index.md", "security/index.md"]


def test_previous_log_entries_are_kept_newest_first():
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())
    earlier = ComposedLogEntry(day=date(2026, 9, 1), lines=("Generated earlier.",))
    composition = composer.compose(
        request_for(converted("a.md", f"# A\n\n{paragraph('a')}"), previous_log=(earlier,))
    )
    assert [entry.day for entry in composition.bundle.log] == [GENERATED_AT.date(), earlier.day]


def test_composer_requires_a_converted_document():
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())
    with pytest.raises(NoConvertibleDocumentsError):
        composer.compose(request_for(skipped_image("scan.png")))


def test_written_bundle_passes_okf_schema_and_loads(tmp_path):
    documents = [
        converted(
            f"{topic}.md",
            f"# {topic.title()} policy\n\n## Scope\n\n{paragraph(topic, 8)}\n\n"
            f"## Steps\n\n1. Open the {topic} form\n2. Fill it in\n3. Send it\n",
        )
        for topic in ("leave", "travel", "security")
    ]
    composer = HybridTopicComposer(clusterer=ScikitLearnTopicClusterer())
    composition = composer.compose(request_for(*documents))
    bundle_root = tmp_path / "bundle"

    written = write_okf_bundle(
        composition.bundle, bundle_root, generated_at=GENERATED_AT, composer=composition.composer
    )

    assert {"index.md", "log.md"} <= set(written)
    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )
    assert validation.findings == ()
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="handbook", root=bundle_root)
    )
    assert len(bundle.concepts) == len(composition.bundle.concepts)
    with pytest.raises(BundleOutputExistsError):
        write_okf_bundle(
            composition.bundle,
            bundle_root,
            generated_at=GENERATED_AT,
            composer=composition.composer,
        )


def test_scikit_learn_clusterer_honours_the_contract():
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
    clustering = ScikitLearnTopicClusterer().cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.9, top_terms=3)
    )
    assert clustering.labels == (0, 0, 1, 1)
    assert all(clustering.similarities[n][n] == 1.0 for n in range(len(documents)))
    assert "leave" in clustering.cluster_terms[0]
    assert clustering.silhouette is not None


def test_scikit_learn_clusterer_survives_an_empty_vocabulary():
    documents = (
        TopicDocument(key="0", title="the", text="and of"),
        TopicDocument(key="1", title="a", text="to 12"),
    )
    clustering = ScikitLearnTopicClusterer().cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.9, top_terms=3)
    )
    assert clustering.labels == (0, 0)
    assert clustering.silhouette is None


def test_documents_without_any_section_text_cannot_be_composed():
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())
    with pytest.raises(NoConvertibleDocumentsError):
        composer.compose(request_for(converted("empty.md", "# Only a title\n")))


def test_numeric_tables_still_cluster_when_every_term_is_common():
    documents = tuple(
        TopicDocument(key=f"{n:04d}", title="Readings", text=f"| value | {n} |") for n in range(12)
    )
    clustering = ScikitLearnTopicClusterer().cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.85, top_terms=3)
    )
    assert len(clustering.labels) == len(documents)


def test_control_characters_in_titles_keep_the_frontmatter_valid(tmp_path):
    composer = HybridTopicComposer(clusterer=FakeTopicClusterer())
    composition = composer.compose(
        request_for(converted("soft.md", f"# Line\x0bbreak\n\n{paragraph('soft')}"))
    )
    bundle_root = tmp_path / "bundle"
    write_okf_bundle(
        composition.bundle, bundle_root, generated_at=GENERATED_AT, composer=composition.composer
    )
    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )
    assert validation.is_conformant


def policy_documents(*topics: str) -> list[ConversionResult]:
    return [
        converted(
            f"{topic}.md",
            f"# {topic.title()} policy\n\n## Scope\n\n{paragraph(topic, 8)}\n\n"
            f"## Steps\n\n1. Open the {topic} form\n2. Fill it in\n3. Send it\n",
        )
        for topic in topics
    ]


def assert_bundle_is_valid(composition: CompositionResult, bundle_root: Path) -> None:
    write_okf_bundle(
        composition.bundle, bundle_root, generated_at=GENERATED_AT, composer=composition.composer
    )
    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )
    assert validation.findings == ()
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="handbook", root=bundle_root)
    )
    assert len(bundle.concepts) == len(composition.bundle.concepts)


AGENT_FOLDERS = (
    AgentFolderProposal(id="f1", title="Leave", description="Time off and absences."),
    AgentFolderProposal(id="f2", title="Travel", description="Business trips."),
    AgentFolderProposal(id="f1", title="Duplicate id", description="Ignored."),
)
AGENT_SMALL_UNITS = AgenticComposerConfig(segmentation=SMALL_UNITS)


def two_section_documents(*topics: str) -> list[ConversionResult]:
    return [
        converted(
            f"{topic}.md",
            f"# {topic.title()} policy\n\n## Scope\n\n{paragraph(topic, 8)}\n\n"
            f"## Steps\n\n{paragraph(f'{topic} step', 8)}\n",
        )
        for topic in topics
    ]


def test_semantic_topic_composer_clusters_on_embeddings(tmp_path):
    clusterer = ScikitLearnEmbeddingTopicClusterer(embedding_model=FakeEmbeddingModel())
    composer = SemanticTopicComposer(clusterer=clusterer)

    composition = composer.compose(request_for(*policy_documents("leave", "travel", "security")))

    assert composition.composer is BundleComposerName.SEMANTIC_TOPIC
    assert composition.bundle.log[0].lines[0].startswith("Generated by semantic_topic")
    assert_bundle_is_valid(composition, tmp_path / "bundle")


def test_embedding_clusterer_honours_the_contract():
    documents = tuple(
        TopicDocument(key=f"k{n}", title=title, text=f"{title} {paragraph(title)}")
        for n, title in enumerate(["leave", "leave days", "laptop", "laptop setup"])
    )
    clusterer = ScikitLearnEmbeddingTopicClusterer(embedding_model=FakeEmbeddingModel())

    clustering = clusterer.cluster(
        TopicClusteringRequest(documents=documents, distance_threshold=0.65, top_terms=2)
    )

    assert len(clustering.labels) == len(documents)
    assert all(row[position] == 1.0 for position, row in enumerate(clustering.similarities))


def concept_proposals(*entries: dict[str, object]) -> tuple[AgentConceptProposal, ...]:
    return tuple(AgentConceptProposal.model_validate(entry) for entry in entries)


def test_agentic_composer_files_sections_into_the_agent_folders(tmp_path):
    planner = FakeConceptPlanner(
        folders=AGENT_FOLDERS,
        concepts=concept_proposals(
            {
                "id": "u1",
                "folder": "f1",
                "title": "Leave scope",
                "description": "Who can take leave.",
                "tags": ["Leave", "leave", " HR "],
                "type": "concept",
                "related": ["u2", "u99"],
                "extra": "ignored",
            },
            {"id": "u2", "folder": "f1", "title": "Requesting leave", "type": "guide"},
            {"id": "u3", "folder": "f2", "title": "Travel scope", "type": "bogus"},
            {"id": "u4", "folder": "f2", "title": "Booking a trip", "type": "guide"},
        ),
    )
    composer = AgenticComposer(planner=planner, config=AGENT_SMALL_UNITS)
    updates: list[ProgressUpdate] = []

    composition = composer.compose(
        request_for(*two_section_documents("leave", "travel")), progress=updates.append
    )

    concepts_by_path = {concept.path: concept for concept in composition.bundle.concepts}
    assert set(concepts_by_path) == {
        "leave/leave-scope.md",
        "leave/requesting-leave.md",
        "travel/travel-scope.md",
        "travel/booking-a-trip.md",
    }
    scope = concepts_by_path["leave/leave-scope.md"]
    assert scope.description == "Who can take leave."
    assert scope.tags == ("leave", "hr")
    assert "- [Requesting leave](requesting-leave.md)" in scope.body
    assert concepts_by_path["leave/requesting-leave.md"].concept_type is ConceptType.GUIDE
    assert concepts_by_path["travel/travel-scope.md"].concept_type is ConceptType.CONCEPT
    assert composition.layout == "agent_folders"
    assert composition.folders == 2
    assert composition.usage == FAKE_PLANNER_USAGE.plus(FAKE_PLANNER_USAGE)
    assert [len(request.units) for request in planner.folder_requests] == [4]
    assert [len(request.catalogue) for request in planner.catalogue_requests] == [4]
    assert updates == [
        ProgressUpdate(step=COMPOSITION_STEP_PLANNING_FOLDERS, done=0, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_CATALOGUING, done=1, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_ASSEMBLING, done=1, total=1),
    ]
    assert_bundle_is_valid(composition, tmp_path / "bundle")


def test_agentic_composer_reports_one_progress_step_per_catalogue_batch():
    planner = FakeConceptPlanner(folders=AGENT_FOLDERS, concepts=())
    composer = AgenticComposer(
        planner=planner, config=AGENT_SMALL_UNITS.model_copy(update={"units_per_batch": 1})
    )
    updates: list[ProgressUpdate] = []

    composer.compose(
        request_for(*two_section_documents("leave", "travel")), progress=updates.append
    )

    cataloguing = [update for update in updates if update.step == COMPOSITION_STEP_CATALOGUING]
    assert [(update.done, update.total) for update in cataloguing] == [
        (1, 4),
        (2, 4),
        (3, 4),
        (4, 4),
    ]
    assert len(planner.catalogue_requests) == 4


def test_agentic_composer_merges_duplicates_and_keeps_unplaced_sections():
    planner = FakeConceptPlanner(
        folders=AGENT_FOLDERS,
        concepts=concept_proposals(
            {"id": "u1", "folder": "f1", "title": "Scope of policies"},
            {"id": "u2", "folder": "missing", "title": "Requesting leave"},
            {"id": "u3", "folder": "f2", "title": "Travel scope", "duplicate_of": "u1"},
        ),
    )
    composer = AgenticComposer(planner=planner, config=AGENT_SMALL_UNITS)

    composition = composer.compose(request_for(*two_section_documents("leave", "travel")))

    paths = [concept.path for concept in composition.bundle.concepts]
    assert composition.merged_duplicates == 1
    assert "leave/scope-of-policies.md" in paths
    assert sum(path.startswith("other/") for path in paths) == 2
    merged = next(concept for concept in composition.bundle.concepts if "scope" in concept.path)
    assert [source.title for source in merged.sources] == ["leave.md", "travel.md"]


def test_agentic_composer_fails_when_the_planner_proposes_no_usable_folder():
    composer = AgenticComposer(
        planner=FakeConceptPlanner(folders=(), concepts=()), config=AGENT_SMALL_UNITS
    )
    with pytest.raises(AgentPlanError, match="plan the folders"):
        composer.compose(request_for(*policy_documents("leave")))


def test_hybrid_composer_reports_each_step_as_it_starts():
    updates: list[ProgressUpdate] = []

    HybridTopicComposer(clusterer=FakeTopicClusterer(), config=SMALL_UNITS).compose(
        request_for(*policy_documents("leave", "travel")), progress=updates.append
    )

    assert updates == [
        ProgressUpdate(step=COMPOSITION_STEP_SEGMENTING, done=0, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_CLUSTERING, done=0, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_ASSEMBLING, done=0, total=1),
        ProgressUpdate(step=COMPOSITION_STEP_ASSEMBLING, done=1, total=1),
    ]
