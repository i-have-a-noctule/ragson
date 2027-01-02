from collections.abc import Awaitable, Callable
from datetime import datetime
from enum import StrEnum

from pydantic import Field
from pydantic.json_schema import SkipJsonSchema

from ragson_sdk.conversion.page_counting import PictureKind
from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_sdk.language_models.schemas import ImagePart
from ragson_server.agents.testset_generation.depth import DepthProfile
from ragson_server.infrastructure.app_database.schemas import QueryType, TestPlan

GENERATION_STEP_READING = "reading"
GENERATION_STEP_PLANNING = "planning"
GENERATION_STEP_WRITING = "writing"
GENERATION_STEP_SAVING = "saving"
UNANSWERABLE_EXPECTED_ANSWER = "Not covered by the knowledge base; the answer should say so"
MINIMUM_QUOTE_LENGTH = 12
MAXIMUM_QUOTE_LENGTH = 400
MAXIMUM_QUESTION_LENGTH = 500
MAXIMUM_ANSWER_LENGTH = 600
MINIMUM_QUESTION_LENGTH = 8


class EvidenceQuote(FrozenModel):
    concept_path: str
    quote: str = Field(min_length=MINIMUM_QUOTE_LENGTH, max_length=MAXIMUM_QUOTE_LENGTH)


class GeneratedCase(FrozenModel):
    query_type: QueryType
    question: str = Field(min_length=MINIMUM_QUESTION_LENGTH, max_length=MAXIMUM_QUESTION_LENGTH)
    expected_answer: str = Field(min_length=1, max_length=MAXIMUM_ANSWER_LENGTH)
    expected_source_paths: tuple[str, ...] = ()
    evidence: tuple[EvidenceQuote, ...] = ()
    # Hidden from the model that writes the text cases: only an image case has a page.
    source_page: SkipJsonSchema[int | None] = Field(default=None, ge=1)


class ImageSource(FrozenModel):
    """One image of the original files: an image file, or a page of a PDF."""

    concept_path: str
    asset_path: str
    page_number: int | None = Field(default=None, ge=1)
    kind: PictureKind


# None when the image can not be read any more.
ImageReader = Callable[[ImageSource], Awaitable[ImagePart | None]]


class FolderProfile(FrozenModel):
    path: str
    concept_count: int = Field(ge=0)
    sample_titles: tuple[str, ...]


class KnowledgeBaseProfile(FrozenModel):
    knowledge_base_id: str
    concept_count: int = Field(ge=0)
    folders: tuple[FolderProfile, ...]
    concept_types: dict[str, int]
    statuses: dict[str, int]
    trust_tiers: dict[str, int]
    stale_concepts: int = Field(ge=0)
    link_count: int = Field(ge=0)
    trust_trap_candidates: int = Field(ge=0)
    largest_folder_size: int = Field(ge=0)
    image_count: int = Field(default=0, ge=0)
    top_tags: tuple[str, ...]


class ConceptSummary(FrozenModel):
    path: str
    title: str
    concept_type: str
    status: str
    trust_tier: str
    tags: tuple[str, ...]


class PlannerOutput(FrozenModel):
    plan: TestPlan


class CaseBatchOutput(FrozenModel):
    cases: tuple[GeneratedCase, ...]


class SeedSet(FrozenModel):
    query_type: QueryType
    concepts: tuple[ConceptDoc, ...] = ()
    near_topics: tuple[str, ...] = ()


class TestPlanPromptRequest(FrozenModel):
    __test__ = False

    profile: KnowledgeBaseProfile
    case_count: int = Field(ge=1)
    query_types: frozenset[QueryType]


class CaseWritingPromptRequest(FrozenModel):
    seed_sets: tuple[SeedSet, ...]
    concept_characters: int = Field(ge=1)
    personas: tuple[str, ...] = Field(min_length=1)
    styles: tuple[str, ...] = Field(min_length=1)


class ImageCasePromptRequest(FrozenModel):
    file_name: str
    persona: str
    style: str


class ImageCheckPromptRequest(FrozenModel):
    question: str
    expected_answer: str


class ImageCaseOutput(FrozenModel):
    """Both fields are null when the image shows nothing that a user would ask about."""

    question: str | None = Field(
        default=None, min_length=MINIMUM_QUESTION_LENGTH, max_length=MAXIMUM_QUESTION_LENGTH
    )
    expected_answer: str | None = Field(
        default=None, min_length=1, max_length=MAXIMUM_ANSWER_LENGTH
    )


class ImageCheckOutput(FrozenModel):
    answer_from_image: str
    agrees: bool


class GenerationInput(FrozenModel):
    generation_id: str
    bundle: KnowledgeBundle
    # Empty for a knowledge base without images and for a model that reads only text.
    images: tuple[ImageSource, ...] = ()
    depth_profile: DepthProfile
    random_seed: int


class GenerationOutput(FrozenModel):
    plan: TestPlan
    cases: tuple[GeneratedCase, ...]
    cases_dropped: int = Field(ge=0)
    usage: ModelUsage
    images_skipped_reason: str | None = None


class TestsetGenerationCheckpoint(FrozenModel):
    """What a generation has paid for so far, saved after each batch so a restart pays it once."""

    __test__ = False

    generation_id: str
    plan: TestPlan | None = None
    kept: tuple[GeneratedCase, ...] = ()
    dropped: int = Field(default=0, ge=0)
    usage: ModelUsage = ModelUsage()
    done_seed_keys: tuple[str, ...] = ()
    testset_id: str | None = None


class GenerationEventKind(StrEnum):
    """A wire contract with apps/console (features/testsets/model/generation-events.ts)."""

    PLANNER_TOOL_CALL = "planner_tool_call"
    PLAN_READY = "plan_ready"
    BATCH_WRITTEN = "batch_written"
    RATE_LIMIT_WAIT = "rate_limit_wait"
    RESUMED = "resumed"
    SAVED = "saved"


class GenerationEvent(FrozenModel):
    """One step of a generation for its live activity: names, counts and paths, never model text."""

    kind: GenerationEventKind
    at: datetime
    tool_name: str | None = None
    concept_path: str | None = None
    query_type: QueryType | None = None
    case_count: int | None = Field(default=None, ge=0)
    query_type_count: int | None = Field(default=None, ge=0)
    kept: int | None = Field(default=None, ge=0)
    dropped: int | None = Field(default=None, ge=0)
    wait_seconds: float | None = Field(default=None, ge=0)
    attempt: int | None = Field(default=None, ge=1)
    attempt_count: int | None = Field(default=None, ge=1)


GenerationEventListener = Callable[[GenerationEvent], None]
PlannerToolListener = Callable[[str, str | None], None]
