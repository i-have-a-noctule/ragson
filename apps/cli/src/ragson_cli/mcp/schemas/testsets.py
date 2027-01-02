from typing import Annotated, Literal

from pydantic import Field

from ragson_cli.mcp.schemas.common import (
    ApiReadModel,
    ProgressView,
    ProviderSelection,
    ToolOutput,
)


class TestsetRow(ApiReadModel):
    testset_id: str
    name: str
    description: str = ""
    source: str
    knowledge_base_ids: list[str] = Field(default_factory=list[str])
    case_count: int


class TestsetListing(ToolOutput):
    testsets: list[TestsetRow]
    urls: dict[str, str]


class TestsetCaseView(ApiReadModel):
    case_id: str
    question: str
    expected_answer: str
    category: str | None = None
    expected_source_paths: list[str] = Field(default_factory=list[str])
    source_page: int | None = None


class TestsetView(ApiReadModel):
    testset_id: str
    name: str
    description: str = ""
    source: str
    knowledge_base_ids: list[str] = Field(default_factory=list[str])
    cases: list[TestsetCaseView] = Field(default_factory=list[TestsetCaseView])


class TestsetDetail(ToolOutput):
    testset_id: str
    name: str
    description: str
    source: str
    knowledge_base_ids: list[str]
    case_count: int
    cases: list[TestsetCaseView]
    url: str


class TestsetCaseInput(ToolOutput):
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    category: str | None = None
    expected_source_paths: list[str] = Field(default_factory=list[str])
    source_page: int | None = Field(
        default=None, ge=1, description="The page of the first source that holds the answer."
    )


class TestsetCaseChange(ToolOutput):
    case_id: str | None = Field(
        default=None, description="Leave out to add a case; give it to change that case."
    )
    question: str | None = None
    expected_answer: str | None = None
    category: str | None = None
    expected_source_paths: list[str] | None = None
    source_page: int | None = Field(
        default=None, ge=1, description="The page of the first source that holds the answer."
    )


class TestsetGenerationSubmissionView(ApiReadModel):
    generation_id: str


class TestsetGenerationView(ApiReadModel):
    generation_id: str
    knowledge_base_id: str
    depth: str
    status: str
    progress: ProgressView | None = None
    cases_kept: int = 0
    cases_dropped: int = 0
    testset_id: str | None = None
    error: str | None = None


TestsetDepth = Literal["quick", "balanced", "extensive"]


class WrittenCases(ToolOutput):
    """Questions and expected answers written for the knowledge base."""

    kind: Literal["cases"] = "cases"
    cases: list[TestsetCaseInput] = Field(min_length=1)
    description: str = ""


class TestsetFile(ToolOutput):
    """A testset file (CSV or JSON) in the inbox."""

    kind: Literal["file"] = "file"
    inbox_path: str = Field(min_length=1, description="A CSV or JSON file in the inbox.")


class GeneratedCases(ToolOutput):
    """Cases a language model writes from the knowledge base. It runs as a job."""

    kind: Literal["generate"] = "generate"
    depth: TestsetDepth = "balanced"
    language_model: ProviderSelection | None = None


TestsetSource = Annotated[WrittenCases | TestsetFile | GeneratedCases, Field(discriminator="kind")]


class TestsetEdit(ToolOutput):
    name: str | None = Field(default=None, min_length=1)
    description: str | None = None
    knowledge_base_ids: list[str] | None = Field(
        default=None, min_length=1, description="Assign the testset to these knowledge bases."
    )
    upsert_cases: list[TestsetCaseChange] = Field(
        default_factory=list[TestsetCaseChange],
        description="Cases without case_id are added; cases with case_id are changed.",
    )
    delete_case_ids: list[str] = Field(
        default_factory=list[str], description="Cases to delete. This can not be undone."
    )
