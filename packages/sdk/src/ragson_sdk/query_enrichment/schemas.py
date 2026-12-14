from collections.abc import Mapping
from enum import StrEnum
from typing import Literal

from pydantic import Field

from ragson_sdk.core.parameters import ParameterSource, ParameterSpec, parameter_guidance
from ragson_sdk.core.schemas import FrozenModel, ModelUsage


class EnrichmentTechnique(StrEnum):
    ROUTING = "routing"
    REWRITING = "rewriting"
    DECOMPOSITION = "decomposition"
    EXPANSION = "expansion"
    HYPOTHETICAL_ANSWER = "hypothetical_answer"


ENRICHMENT_ORDER: tuple[EnrichmentTechnique, ...] = (
    EnrichmentTechnique.ROUTING,
    EnrichmentTechnique.REWRITING,
    EnrichmentTechnique.DECOMPOSITION,
    EnrichmentTechnique.EXPANSION,
    EnrichmentTechnique.HYPOTHETICAL_ANSWER,
)
LANGUAGE_MODEL_TECHNIQUES = frozenset(ENRICHMENT_ORDER) - {EnrichmentTechnique.ROUTING}

EnrichmentModelRole = Literal["enrichment_llm", "decision"]

DEFAULT_MINIMUM_ROUTE_PROBABILITY = 0.5
DEFAULT_MAXIMUM_ROUTED_FOLDERS = 2
DEFAULT_MAXIMUM_SUB_QUESTIONS = 3
DEFAULT_MAXIMUM_EXPANSION_TERMS = 4

ROUTER_SOURCE = ParameterSource(
    label="LlamaIndex, routers that pick the indexes a question needs",
    url="https://docs.llamaindex.ai/en/stable/module_guides/querying/router/",
)
QUERY_REWRITING_SOURCE = ParameterSource(
    label="Ma et al. 2023, Query rewriting for retrieval-augmented LLMs",
    url="https://arxiv.org/abs/2305.14283",
)
LEAST_TO_MOST_SOURCE = ParameterSource(
    label="Zhou et al. 2022, Least-to-most prompting",
    url="https://arxiv.org/abs/2205.10625",
)
QUERY2DOC_SOURCE = ParameterSource(
    label="Wang et al. 2023, Query2doc: query expansion with LLMs",
    url="https://arxiv.org/abs/2303.07678",
)
HYDE_SOURCE = ParameterSource(
    label="Gao et al. 2022, Precise zero-shot dense retrieval (HyDE)",
    url="https://arxiv.org/abs/2212.10496",
)


class QueryPlan(FrozenModel):
    question: str = Field(min_length=1)
    search_queries: tuple[str, ...] = Field(min_length=1)
    root_folders: tuple[str, ...] = ()


class EnrichmentRequest(FrozenModel):
    plan: QueryPlan
    available_root_folders: tuple[str, ...] = ()


class EnrichmentResult(FrozenModel):
    plan: QueryPlan
    usage: ModelUsage = ModelUsage()


class EnrichmentStep(FrozenModel):
    technique: EnrichmentTechnique
    search_queries: tuple[str, ...]
    root_folders: tuple[str, ...] = ()
    model: str | None = None
    usage: ModelUsage = ModelUsage()
    latency_ms: float = Field(ge=0)


class EnrichmentOutcome(FrozenModel):
    plan: QueryPlan
    steps: tuple[EnrichmentStep, ...]
    usage: ModelUsage = ModelUsage()


class ExpansionTerms(FrozenModel):
    query_number: int = Field(ge=1)
    terms: tuple[str, ...]


class RoutingSettings(FrozenModel):
    minimum_probability: float = Field(
        default=DEFAULT_MINIMUM_ROUTE_PROBABILITY,
        ge=0.05,
        le=0.95,
        title="Minimum folder probability",
        description=(
            "A folder is searched when the decision model gives it at least this probability. "
            "When no folder passes, the search uses the whole index."
        ),
        json_schema_extra=parameter_guidance(recommended_range="0.4-0.6", sources=(ROUTER_SOURCE,)),
    )
    maximum_folders: int = Field(
        default=DEFAULT_MAXIMUM_ROUTED_FOLDERS,
        ge=1,
        le=10,
        title="Folders per question",
        description="The most root folders one question is searched in, the likeliest first.",
        json_schema_extra=parameter_guidance(recommended_range="1-3", sources=(ROUTER_SOURCE,)),
    )


class RewritingSettings(FrozenModel):
    keep_original_query: bool = Field(
        default=False,
        title="Search the original question too",
        description=(
            "Also search the question as the user wrote it, and fuse it with the rewrite."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="off", sources=(QUERY_REWRITING_SOURCE,)
        ),
    )


class DecompositionSettings(FrozenModel):
    maximum_sub_questions: int = Field(
        default=DEFAULT_MAXIMUM_SUB_QUESTIONS,
        ge=2,
        le=6,
        title="Sub-questions",
        description=(
            "The most sub-questions the model splits a question into. Each one adds a search."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="2-4", sources=(LEAST_TO_MOST_SOURCE,)
        ),
    )


class ExpansionSettings(FrozenModel):
    maximum_terms: int = Field(
        default=DEFAULT_MAXIMUM_EXPANSION_TERMS,
        ge=1,
        le=10,
        title="Related terms",
        description="The most related terms the model adds to each search query.",
        json_schema_extra=parameter_guidance(recommended_range="3-6", sources=(QUERY2DOC_SOURCE,)),
    )


class HypotheticalAnswerSettings(FrozenModel):
    keep_original_query: bool = Field(
        default=True,
        title="Search the original query too",
        description="Also search each query next to its hypothetical answer, and fuse the lists.",
        json_schema_extra=parameter_guidance(recommended_range="on", sources=(HYDE_SOURCE,)),
    )


ENRICHMENT_SETTINGS_MODELS: Mapping[EnrichmentTechnique, type[FrozenModel]] = {
    EnrichmentTechnique.ROUTING: RoutingSettings,
    EnrichmentTechnique.REWRITING: RewritingSettings,
    EnrichmentTechnique.DECOMPOSITION: DecompositionSettings,
    EnrichmentTechnique.EXPANSION: ExpansionSettings,
    EnrichmentTechnique.HYPOTHETICAL_ANSWER: HypotheticalAnswerSettings,
}


class QueryEnrichmentConfig(FrozenModel):
    """A technique is on when its settings are present."""

    routing: RoutingSettings | None = None
    rewriting: RewritingSettings | None = None
    decomposition: DecompositionSettings | None = None
    expansion: ExpansionSettings | None = None
    hypothetical_answer: HypotheticalAnswerSettings | None = None

    @property
    def techniques(self) -> tuple[EnrichmentTechnique, ...]:
        settings_by_technique = {
            EnrichmentTechnique.ROUTING: self.routing,
            EnrichmentTechnique.REWRITING: self.rewriting,
            EnrichmentTechnique.DECOMPOSITION: self.decomposition,
            EnrichmentTechnique.EXPANSION: self.expansion,
            EnrichmentTechnique.HYPOTHETICAL_ANSWER: self.hypothetical_answer,
        }
        return tuple(
            technique
            for technique in ENRICHMENT_ORDER
            if settings_by_technique[technique] is not None
        )

    @property
    def uses_language_model(self) -> bool:
        return not LANGUAGE_MODEL_TECHNIQUES.isdisjoint(self.techniques)


class EnrichmentTechniqueCatalog(FrozenModel):
    technique: EnrichmentTechnique
    label: str
    description: str
    model_role: EnrichmentModelRole
    parameters: list[ParameterSpec]
    available: bool = True
    unavailable_reason: str | None = None
