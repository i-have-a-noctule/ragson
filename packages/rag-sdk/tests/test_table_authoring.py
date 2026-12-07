import hashlib
from datetime import UTC, datetime
from pathlib import Path

import pytest

from rag_sdk.authoring.composers.hybrid_topic import HybridTopicComposer
from rag_sdk.authoring.errors import NoConvertibleDocumentsError
from rag_sdk.authoring.format_routing import FormatRoutedAuthoring
from rag_sdk.authoring.okf_writer import write_okf_bundle
from rag_sdk.authoring.schemas import (
    PROFILING_TABLES_STEP,
    BundleValidationRequest,
    CompositionRequest,
    TableAuthoringRequest,
)
from rag_sdk.authoring.table_authors.rows_as_text import RowsAsTextAuthor
from rag_sdk.authoring.table_authors.table_profiles import TableProfileAuthor
from rag_sdk.authoring.table_describers.language_model import LanguageModelTableDescriber
from rag_sdk.authoring.table_describers.template import TemplateTableDescriber
from rag_sdk.authoring.table_extraction import extract_tables
from rag_sdk.conversion.formats import format_family_of
from rag_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from rag_sdk.conversion.schemas import (
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    DocumentFormat,
    FormatFamily,
    SourceDocument,
)
from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.core.schemas import ModelUsage
from rag_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator
from rag_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from rag_sdk.knowledge.schemas import KnowledgeBaseSource
from rag_sdk.language_models.errors import (
    LanguageModelAuthenticationError,
    LanguageModelRequestError,
)
from rag_sdk.prompts.schemas import PromptName
from rag_sdk.tables.schemas import table_ids_of
from rag_sdk.testing.authoring import FakeTopicClusterer
from rag_sdk.testing.language_models import FAKE_USAGE, ScriptedLanguageModel

GENERATED_AT = datetime(2026, 12, 6, 9, 30, tzinfo=UTC)
TRAVEL_CSV = """| Expense ID | Date | Employee | Amount USD | Status |
| --- | --- | --- | --- | --- |
| EXP-1001 | 2026-03-14 | Mira Chen | 412.10 | Approved |
| EXP-1002 | 2026-04-02 | Tomas Berg | 12.40 | Pending |
| EXP-1003 | 2026-10-31 | Mira Chen | 1899.55 | Approved |
"""
WORKBOOK = """## Expenses

| Expense ID | Amount USD |
| --- | --- |
| EXP-1 | 12.4 |

## Notes

|  |
| --- |
| These are notes about the workbook. |

## Headcount

| Team | People |
| --- | --- |
| Ops | 4 |
"""
HANDBOOK = """# Travel policy

Employees book hotels through the travel desk. Receipts are due within thirty days.
Every trip needs approval from a manager before the booking.
"""


def converted(file_name: str, document_format: DocumentFormat, markdown: str) -> ConversionResult:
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
        converter=DocumentConverterName.ANYDOC,
        title=first_heading_title(blocks),
        blocks=blocks,
        markdown=markdown,
    )


def request_for(*documents: ConversionResult) -> CompositionRequest:
    return CompositionRequest(
        knowledge_base_id="operations",
        title="Operations",
        documents=documents,
        generated_at=GENERATED_AT,
    )


def routed_authoring(*, with_tables: bool = True) -> FormatRoutedAuthoring:
    return FormatRoutedAuthoring(
        composer=HybridTopicComposer(clusterer=FakeTopicClusterer()),
        table_author=TableProfileAuthor(describer=TemplateTableDescriber())
        if with_tables
        else RowsAsTextAuthor(),
    )


def test_spreadsheets_and_csv_files_are_tabular():
    assert format_family_of(DocumentFormat.XLSX) is FormatFamily.TABULAR
    assert format_family_of(DocumentFormat.CSV) is FormatFamily.TABULAR
    assert format_family_of(DocumentFormat.PPTX) is FormatFamily.PROSE


def test_each_sheet_becomes_one_table_and_notes_stay_prose():
    extraction = extract_tables(
        converted("operations-workbook.xlsx", DocumentFormat.XLSX, WORKBOOK), set()
    )
    assert [table.table_id for table in extraction.tables] == [
        "operations_workbook__expenses",
        "operations_workbook__headcount",
    ]
    assert extraction.prose_remainder is not None
    assert "notes about the workbook" in extraction.prose_remainder.markdown
    assert "Headcount" not in extraction.prose_remainder.markdown


def test_a_csv_table_keeps_the_file_stem_as_its_id():
    taken_ids = {"travel_expenses_2026"}
    extraction = extract_tables(
        converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV), taken_ids
    )
    assert extraction.tables[0].table_id == "travel_expenses_2026_2"
    assert extraction.tables[0].sheet is None
    assert extraction.prose_remainder is None


def test_template_profile_names_every_column_and_the_table_id():
    tables = TableProfileAuthor(describer=TemplateTableDescriber()).author(
        TableAuthoringRequest(
            knowledge_base_id="operations",
            documents=(converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV),),
        )
    )
    concept = tables.concepts[0]
    for column in ("expense_id", "date", "employee", "amount_usd", "status"):
        assert f"- {column} (" in concept.body
    assert "- amount_usd (Amount USD): number, from 12.40 to 1899.55, mean 774.68" in concept.body
    assert "- status (Status): text, 2 values: Approved, Pending" in concept.body
    assert "query_table with table_id `travel_expenses_2026`" in concept.body
    assert concept.path == "tables/travel_expenses_2026.md"
    assert table_ids_of(source.resource for source in concept.sources) == ("travel_expenses_2026",)


def test_routed_bundle_holds_table_profiles_and_prose_concepts(tmp_path):
    progress_updates: list[ProgressUpdate] = []
    routed = routed_authoring().compose(
        request_for(
            converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV),
            converted("operations-workbook.xlsx", DocumentFormat.XLSX, WORKBOOK),
            converted("travel-policy.md", DocumentFormat.MARKDOWN, HANDBOOK),
        ),
        progress=progress_updates.append,
    )
    concept_paths = {concept.path for concept in routed.composition.bundle.concepts}
    assert {
        "tables/travel_expenses_2026.md",
        "tables/operations_workbook__expenses.md",
        "tables/operations_workbook__headcount.md",
    } <= concept_paths
    assert len(routed.tables) == 3
    assert progress_updates[0] == ProgressUpdate(step=PROFILING_TABLES_STEP, done=0, total=2)
    assert_bundle_is_valid(routed.composition, tmp_path / "bundle")


def test_a_draft_with_only_a_csv_file_publishes_a_valid_bundle(tmp_path):
    routed = routed_authoring().compose(
        request_for(converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV))
    )
    assert [concept.path for concept in routed.composition.bundle.concepts] == [
        "tables/travel_expenses_2026.md"
    ]
    assert_bundle_is_valid(routed.composition, tmp_path / "bundle")


def test_rows_as_text_keeps_the_composer_output():
    request = request_for(converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV))
    routed = routed_authoring(with_tables=False).compose(request)
    direct = HybridTopicComposer(clusterer=FakeTopicClusterer()).compose(request)
    assert routed.tables == ()
    assert routed.tables_kept_as_text == ()
    assert routed.composition == direct


def test_a_csv_without_named_columns_goes_to_the_prose_path():
    messy_csv = (
        "|  |  |\n| --- | --- |\n| # Expenses of Tomas Berg in Austin |  |\n"
        "| Client dinner: 293 USD |  |\n| Taxi: 251 USD |  |\n"
    )
    routed = routed_authoring().compose(
        request_for(converted("scratch.csv", DocumentFormat.CSV, messy_csv))
    )
    assert routed.tables == ()
    assert not any(
        concept.path.startswith("tables/") for concept in routed.composition.bundle.concepts
    )


def test_a_failed_tabular_file_alone_cannot_be_composed():
    failed_csv = converted("broken.csv", DocumentFormat.CSV, "").model_copy(
        update={"status": ConversionStatus.FAILED, "error": "unreadable"}
    )
    with pytest.raises(NoConvertibleDocumentsError):
        routed_authoring().compose(request_for(failed_csv))


def assert_bundle_is_valid(composition, bundle_root: Path) -> None:
    write_okf_bundle(
        composition.bundle, bundle_root, generated_at=GENERATED_AT, composer=composition.composer
    )
    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )
    assert validation.findings == ()
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="operations", root=bundle_root)
    )
    assert len(bundle.concepts) == len(composition.bundle.concepts)


class FailingLanguageModel(ScriptedLanguageModel):
    def __init__(self, error: Exception) -> None:
        super().__init__(contents=())
        self._error = error

    def _complete(self, request):
        raise self._error


def travel_table_request() -> TableAuthoringRequest:
    return TableAuthoringRequest(
        knowledge_base_id="operations",
        documents=(converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV),),
    )


def test_language_model_adds_one_subject_paragraph_to_the_profile():
    subject = "Each row is one travel expense that an employee filed for approval."
    language_model = ScriptedLanguageModel([subject])
    tables = TableProfileAuthor(
        describer=LanguageModelTableDescriber(language_model=language_model)
    ).author(travel_table_request())
    template_tables = TableProfileAuthor(describer=TemplateTableDescriber()).author(
        travel_table_request()
    )
    body = tables.concepts[0].body
    assert subject in body
    assert body.replace(f"{subject}\n\n", "") == template_tables.concepts[0].body
    assert tables.usage == FAKE_USAGE
    assert language_model.requests[0].prompt_name == PromptName.AUTHORING_TABLE_SUBJECT.value


def test_a_provider_outage_keeps_the_template_profile():
    describer = LanguageModelTableDescriber(
        language_model=FailingLanguageModel(LanguageModelRequestError("timeout"))
    )
    tables = TableProfileAuthor(describer=describer).author(travel_table_request())
    template_tables = TableProfileAuthor(describer=TemplateTableDescriber()).author(
        travel_table_request()
    )
    assert tables.concepts == template_tables.concepts
    assert tables.usage == ModelUsage()


def test_a_rejected_key_still_fails_the_draft():
    describer = LanguageModelTableDescriber(
        language_model=FailingLanguageModel(LanguageModelAuthenticationError("bad key"))
    )
    with pytest.raises(LanguageModelAuthenticationError):
        TableProfileAuthor(describer=describer).author(travel_table_request())


DUPLICATE_COLUMNS_CSV = """|  |  |  |
| --- | --- | --- |
| Name | Score | Score |
| Ada | 9 | 7 |
| Grace | 8 | 10 |
"""
LONG_ROW_CSV = """|  |  |  |  |  |
| --- | --- | --- | --- | --- |
| Item | Qty | Price |  |  |
| bolt | 10 | 0.25 |  |  |
| nut | 20 | 0.10 | SPILL-1 | SPILL-2 |
"""
HEADER_ONLY_CSV = """|  |  |  |
| --- | --- | --- |
| region | manager | budget |
"""
TWO_SHEET_WORKBOOK = """## Expenses

| Expense ID | Amount USD |
| --- | --- |
| EXP-1 | 12.4 |

## Headcount

| Team | People |
| --- | --- |
| Ops | 4 |
"""
NUMBERS_ONLY_CSV = """|  |  |
| --- | --- |
| 1 | 2 |
| 3 | 4 |
"""


def column_names(markdown: str) -> list[str]:
    extraction = extract_tables(converted("scores.csv", DocumentFormat.CSV, markdown), set())
    return [column.name for column in extraction.tables[0].columns]


def test_an_empty_header_takes_the_first_row_of_labels():
    assert column_names(DUPLICATE_COLUMNS_CSV) == ["name", "score", "score_2"]
    assert column_names(LONG_ROW_CSV) == ["item", "qty", "price", "column", "column_2"]
    long_rows = extract_tables(
        converted("parts.csv", DocumentFormat.CSV, LONG_ROW_CSV), set()
    ).tables[0]
    assert long_rows.rows[1] == ("nut", "20", "0.10", "SPILL-1", "SPILL-2")


def test_a_first_row_of_numbers_is_not_promoted_to_a_header():
    extraction = extract_tables(converted("grid.csv", DocumentFormat.CSV, NUMBERS_ONLY_CSV), set())
    assert extraction.tables == ()


def test_unlabelled_columns_show_only_their_name_in_the_profile():
    tables = TableProfileAuthor(describer=TemplateTableDescriber()).author(
        TableAuthoringRequest(
            knowledge_base_id="operations",
            documents=(converted("parts.csv", DocumentFormat.CSV, LONG_ROW_CSV),),
        )
    )
    assert "- column: text, 1 value: SPILL-1" in tables.concepts[0].body
    assert "()" not in tables.concepts[0].body


def test_tabular_files_without_a_table_are_reported_as_kept_as_text():
    routed = routed_authoring().compose(
        request_for(
            converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV),
            converted("header-only.csv", DocumentFormat.CSV, HEADER_ONLY_CSV),
            converted("travel-policy.md", DocumentFormat.MARKDOWN, HANDBOOK),
        )
    )
    assert routed.tables_kept_as_text == ("header-only.csv",)


def root_intro(routed) -> str:
    indexes = routed.composition.bundle.indexes
    return next(index.body_intro for index in indexes if index.directory == "")


def test_a_tables_only_bundle_names_its_layout_and_counts():
    routed = routed_authoring().compose(
        request_for(converted("operations-workbook.xlsx", DocumentFormat.XLSX, TWO_SHEET_WORKBOOK))
    )
    assert routed.composition.layout == "table_profiles"
    assert root_intro(routed) == "Knowledge base of 2 tables from 1 document."
    assert routed.composition.bundle.log[0].lines[0] == (
        "Generated by hybrid_topic from 0 documents (layout: table_profiles)."
    )


def test_a_mixed_bundle_intro_counts_documents_and_tables():
    routed = routed_authoring().compose(
        request_for(
            converted("travel-expenses-2026.csv", DocumentFormat.CSV, TRAVEL_CSV),
            converted("operations-workbook.xlsx", DocumentFormat.XLSX, WORKBOOK),
            converted("travel-policy.md", DocumentFormat.MARKDOWN, HANDBOOK),
        )
    )
    assert root_intro(routed) == (
        "Knowledge base generated from 2 documents. It also holds 3 tables from 2 documents."
    )
