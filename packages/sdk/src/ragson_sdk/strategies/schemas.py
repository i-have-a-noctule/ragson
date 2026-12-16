from collections.abc import Mapping
from datetime import datetime
from enum import StrEnum
from typing import Literal, Self, override

from pydantic import (
    ConfigDict,
    Field,
    GetJsonSchemaHandler,
    RootModel,
    SerializeAsAny,
    TypeAdapter,
    ValidationError,
    model_validator,
)
from pydantic.json_schema import JsonSchemaValue
from pydantic_core import CoreSchema, InitErrorDetails, PydanticUndefined, core_schema

from ragson_sdk.answering.schemas import AnswerApproach, AnswerGeneratorName, SentPrompt
from ragson_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from ragson_sdk.core.parameters import (
    ParameterCondition,
    ParameterOption,
    ParameterSource,
    ParameterSpec,
    choice_guidance,
    parameter_guidance,
)
from ragson_sdk.core.schemas import (
    DEFAULT_INDEX_ID,
    MAXIMUM_QUESTION_CHARACTERS,
    FrozenModel,
    JsonObject,
    LatencyComponent,
    ModelUsage,
    TokenUsage,
)
from ragson_sdk.fusion.schemas import (
    DEFAULT_FUSION_WEIGHT,
    DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT,
    MAXIMUM_FUSION_WEIGHT,
    RankFusionConfig,
    RankFusionName,
)
from ragson_sdk.lexical_stores.schemas import (
    DEFAULT_LEXICAL_COLUMN_WEIGHT,
    MAXIMUM_LEXICAL_COLUMN_WEIGHT,
    LexicalColumnWeights,
)
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentOutcome,
    EnrichmentStep,
    EnrichmentTechnique,
    QueryEnrichmentConfig,
)
from ragson_sdk.retrieval.schemas import (
    DEFAULT_DAMPING,
    DEFAULT_GRAPH_MAX_HOPS,
    DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY,
    DEFAULT_GRAPH_SEED_CHUNK_COUNT,
    DEFAULT_LINKED_FACT_COUNT,
    DEFAULT_PASSAGE_SEED_WEIGHT,
    EntityGraphRetrievalConfig,
    GraphRetrievalConfig,
)
from ragson_sdk.selection.schemas import MinimumScoreConfig, SelectionResult
from ragson_sdk.strategies.pipeline import PipelineStageSpec
from ragson_sdk.tables.schemas import MAXIMUM_QUERY_ROWS

StrategyName = Literal[
    "simple",
    "hybrid_bm25",
    "hybrid_bm25_rerank",
    "evidence_judge",
    "knowledge_graph",
    "entity_graph",
    "agentic",
]


class StrategyRequirement(StrEnum):
    RERANKER = "reranker"
    EVIDENCE_JUDGE = "evidence_judge"
    GRAPH_STORE = "graph_store"


DEFAULT_TOP_K = 5
DEFAULT_AGENT_SEARCH_RESULT_COUNT = 5
DEFAULT_AGENT_SEARCH_CANDIDATE_COUNT = 20
DEFAULT_AGENT_MAX_TOOL_RESULT_CHARACTERS = 4000
DEFAULT_AGENT_MAX_QUERY_ROWS = 50
MAXIMUM_TEMPERATURE = 2.0
DEFAULT_ANSWER_TEMPERATURE = 0.1
DEFAULT_AGENT_TURN_TEMPERATURE = 0.1
DEFAULT_ENRICHMENT_TEMPERATURE = 0.3
DEFAULT_JUDGE_TEMPERATURE = 0.1
TEMPERATURE_PARAMETER_NAMES = (
    "answer_temperature",
    "agent_turn_temperature",
    "enrichment_temperature",
    "judge_temperature",
)

LOST_IN_THE_MIDDLE_SOURCE = ParameterSource(
    label="Liu et al. 2023, Lost in the Middle",
    url="https://arxiv.org/abs/2307.03172",
)
TOP_K_TUNING_SOURCE = ParameterSource(
    label="How many chunks to retrieve: tuning top-k",
    url="https://barkingiguana.com/writing/how-many-chunks-to-retrieve-tuning-top-k/",
)
RECIPROCAL_RANK_FUSION_PAPER_SOURCE = ParameterSource(
    label="Cormack et al. 2009, Reciprocal Rank Fusion",
    url="https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf",
)
ELASTICSEARCH_RANK_FUSION_SOURCE = ParameterSource(
    label="Elasticsearch reciprocal rank fusion reference",
    url="https://www.elastic.co/docs/reference/elasticsearch/rest-apis/reciprocal-rank-fusion",
)
QUANTIZATION_RESCORE_SOURCE = ParameterSource(
    label="Qdrant: rescoring and oversampling of quantized vectors",
    url="https://qdrant.tech/documentation/guides/quantization/",
)
SQLITE_FTS5_BM25_SOURCE = ParameterSource(
    label="SQLite FTS5, the bm25() function",
    url="https://www.sqlite.org/fts5.html#the_bm25_function",
)
RANKLLM_SOURCE = ParameterSource(
    label="RankLLM: listwise reranking with a 20-passage window",
    url="https://arxiv.org/abs/2505.19284",
)
CONTEXTUAL_RETRIEVAL_SOURCE = ParameterSource(
    label="Anthropic, Contextual Retrieval (rerank a wide pool, keep the top 20)",
    url="https://www.anthropic.com/news/contextual-retrieval",
)
CORRECTIVE_RAG_SOURCE = ParameterSource(
    label="Yan et al. 2024, Corrective RAG",
    url="https://arxiv.org/abs/2401.15884",
)
GRAPHRAG_CONFIG_SOURCE = ParameterSource(
    label="Microsoft GraphRAG local search settings",
    url="https://microsoft.github.io/graphrag/config/yaml/",
)
HIPPORAG_SOURCE = ParameterSource(
    label="Gutiérrez et al. 2025, HippoRAG 2",
    url="https://arxiv.org/abs/2502.14802",
)
AGENTIC_FAILURE_MODES_SOURCE = ParameterSource(
    label="Agentic RAG failure modes: retrieval thrash and tool storms",
    url="https://towardsdatascience.com/agentic-rag-failure-modes-retrieval-thrash-tool-storms-and-context-bloat-and-how-to-spot-them-early",
)
LANGGRAPH_AGENT_LIMITS_SOURCE = ParameterSource(
    label="LangChain, running an agent with an iteration limit",
    url="https://docs.langchain.com/oss/python/run-an-agent",
)

MAXIMAL_MARGINAL_RELEVANCE_SOURCE = ParameterSource(
    label="Carbonell and Goldstein 1998, Maximal Marginal Relevance",
    url="https://dl.acm.org/doi/10.1145/290941.291025",
)
CITATION_GENERATION_SOURCE = ParameterSource(
    label="Gao et al. 2023, Enabling LLMs to generate text with citations",
    url="https://arxiv.org/abs/2305.14627",
)
TEMPERATURE_SOURCE = ParameterSource(
    label="OpenAI API reference, sampling temperature",
    url="https://platform.openai.com/docs/api-reference/chat/create",
)
WEAVIATE_FUSION_SOURCE = ParameterSource(
    label="Weaviate, hybrid search fusion algorithms",
    url="https://weaviate.io/blog/hybrid-search-fusion-algorithms",
)

RANK_FUSION_OPTIONS = (
    ParameterOption(
        value=RankFusionName.RECIPROCAL_RANK,
        label="Reciprocal rank",
        description="Adds 1 / (k + rank) from each list, so only the order of a list counts.",
    ),
    ParameterOption(
        value=RankFusionName.RELATIVE_SCORE,
        label="Relative score",
        description=(
            "Scales each list's scores to 0-1 and averages them, so the size of a lead counts."
        ),
    ),
)

RANK_FUSION_DESCRIPTION = (
    "How the ranked lists merge into one. Relative score fusion ignores the rank fusion constant."
)
# The FTS5 lexical store replaced rank_bm25, but saved experiments and browser overrides still
# send these names.
RETIRED_PARAMETER_NAMES = frozenset(
    {"lexical_scorer", "bm25_term_frequency_saturation", "bm25_length_normalization"}
)
# A saved parameter set lists every strategy, so experiments saved before the query enrichment
# layer replaced multi_query still hold its parameters.
RETIRED_STRATEGY_NAMES = frozenset({"multi_query"})

ANSWER_GENERATOR_OPTIONS = (
    ParameterOption(
        value=AnswerGeneratorName.SINGLE_PROMPT,
        label="Single prompt",
        description="One prompt answers from the passages and cites them as it writes.",
    ),
    ParameterOption(
        value=AnswerGeneratorName.CITE_FIRST,
        label="Cite first",
        description="The model lists the passages it relies on, then answers from them only.",
    ),
)


class ContextDeliveryName(StrEnum):
    INJECT = "inject"
    SEARCH_TOOL = "search_tool"


DEFAULT_MAX_SEARCHES = 3
MAXIMUM_SEARCHES = 10
CONTEXT_DELIVERY_OPTIONS = (
    ParameterOption(
        value=ContextDeliveryName.INJECT,
        label="Inject passages",
        description="The pipeline retrieves first, then the passages go in the answer prompt.",
    ),
    ParameterOption(
        value=ContextDeliveryName.SEARCH_TOOL,
        label="Search tool",
        description=(
            "The answer model calls a search tool that runs this pipeline, with its own search "
            "queries and metadata filters, then answers from what it found."
        ),
    ),
)
SEARCH_TOOL_ONLY = ParameterCondition(
    parameter="context_delivery", equals=ContextDeliveryName.SEARCH_TOOL.value
)


class StrategyParameters(FrozenModel):
    enrichment_temperature: float = Field(
        default=DEFAULT_ENRICHMENT_TEMPERATURE,
        ge=0,
        le=MAXIMUM_TEMPERATURE,
        title="Enrichment temperature",
        description=(
            "Sampling temperature of the query enrichment calls. A higher value gives more "
            "varied search queries, expansions and hypothetical answers."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0-0.5", sources=(TEMPERATURE_SOURCE,)
        ),
    )
    rescore_quantized: bool = Field(
        default=True,
        title="Rescore quantized vectors",
        description=(
            "Reads more candidates with the int8 or binary vectors, then orders them with the "
            "full vectors. It changes nothing on a float32 index. Off is faster and shows what "
            "the smaller vectors lose."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="on", sources=(QUANTIZATION_RESCORE_SOURCE,)
        ),
    )


class AnsweringParameters(StrategyParameters):
    answer_temperature: float = Field(
        default=DEFAULT_ANSWER_TEMPERATURE,
        ge=0,
        le=MAXIMUM_TEMPERATURE,
        title="Answer temperature",
        description=(
            "Sampling temperature of the answer. A low value keeps answers stable between runs, "
            "so contenders differ by retrieval, not by chance."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0-0.3", sources=(TEMPERATURE_SOURCE,)
        ),
    )


class RankedRetrievalParameters(AnsweringParameters):
    top_k: int = Field(
        default=DEFAULT_TOP_K,
        ge=1,
        le=20,
        title="Passages per answer",
        description=(
            "How many passages reach the answer prompt. Past roughly 10, extra passages "
            "cost tokens and bury the useful ones in the middle of the prompt."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="3-10", sources=(LOST_IN_THE_MIDDLE_SOURCE, TOP_K_TUNING_SOURCE)
        ),
    )
    answer_generator: AnswerGeneratorName = Field(
        default=AnswerGeneratorName.SINGLE_PROMPT,
        title="Answer style",
        description=(
            "How the model turns the selected passages into an answer. Cite first makes the "
            "model name its evidence before it writes."
        ),
        json_schema_extra=choice_guidance(
            options=ANSWER_GENERATOR_OPTIONS,
            recommended_range="Single prompt",
            sources=(CITATION_GENERATION_SOURCE,),
        ),
    )
    minimum_passage_score: float = Field(
        default=0.0,
        ge=0,
        le=1,
        title="Minimum passage score",
        description=(
            "A passage that scores below this never reaches the answer, even when fewer than the "
            "passages per answer remain. The score is the reranker's after a rerank, else the "
            "retriever's. A vector score is the cosine similarity, with a negative one at 0. "
            "BM25 scores are relative to the top passage; a rank fusion score is "
            "relative to a passage ranked first in every list, so more lists lower it. A knowledge "
            "graph neighbor scores a seed score times the decay per hop, so a minimum above that "
            "drops the neighbors. 0 keeps every passage."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0-0.3", sources=(CORRECTIVE_RAG_SOURCE,)
        ),
    )
    passage_diversity: float = Field(
        default=0.0,
        ge=0,
        le=1,
        title="Passage diversity",
        description=(
            "How much a passage loses when it repeats one already chosen (MMR). 0 keeps the order "
            "of relevance; a higher value moves near-duplicates below the passages per answer."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0.2-0.5", sources=(MAXIMAL_MARGINAL_RELEVANCE_SOURCE,)
        ),
    )

    context_delivery: ContextDeliveryName = Field(
        default=ContextDeliveryName.INJECT,
        title="Context",
        description=(
            "How the answer model gets the context. Search tool lets the model choose its "
            "search queries and filter by type, tags, status, trust tier and folder."
        ),
        json_schema_extra=choice_guidance(
            options=CONTEXT_DELIVERY_OPTIONS,
            recommended_range="Inject passages",
            sources=(AGENTIC_FAILURE_MODES_SOURCE,),
        ),
    )
    max_searches: int = Field(
        default=DEFAULT_MAX_SEARCHES,
        ge=1,
        le=MAXIMUM_SEARCHES,
        title="Max searches",
        description=(
            "How many times the answer model may call the search tool. At the cap it answers "
            "with the passages it found."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="2-5",
            sources=(LANGGRAPH_AGENT_LIMITS_SOURCE,),
            shown_when=SEARCH_TOOL_ONLY,
        ),
    )

    @property
    def minimum_score_config(self) -> MinimumScoreConfig:
        return MinimumScoreConfig(minimum_score=self.minimum_passage_score)


class HybridSearchParameters(StrategyParameters):
    """The settings of a vector and a BM25 search fused into one ranking."""

    rank_fusion: RankFusionName = Field(
        default=RankFusionName.RECIPROCAL_RANK,
        title="Fusion method",
        description=RANK_FUSION_DESCRIPTION,
        json_schema_extra=choice_guidance(
            options=RANK_FUSION_OPTIONS,
            recommended_range="Reciprocal rank",
            sources=(RECIPROCAL_RANK_FUSION_PAPER_SOURCE, WEAVIATE_FUSION_SOURCE),
        ),
    )
    rank_fusion_smoothing_constant: int = Field(
        default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT,
        ge=1,
        le=200,
        title="Rank fusion constant (k)",
        description=(
            "Each list adds its weight / (k + rank) to a passage. A higher k flattens the gap "
            "between neighboring ranks, so passages both searches agree on win over a single "
            "top hit."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="60",
            sources=(RECIPROCAL_RANK_FUSION_PAPER_SOURCE, ELASTICSEARCH_RANK_FUSION_SOURCE),
        ),
    )
    semantic_fusion_weight: float = Field(
        default=DEFAULT_FUSION_WEIGHT,
        ge=0,
        le=MAXIMUM_FUSION_WEIGHT,
        title="Semantic weight",
        description=(
            "How much the vector (meaning) ranking counts in the fusion, against the lexical "
            "weight. 0 ignores it."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0.5-2",
            sources=(WEAVIATE_FUSION_SOURCE, ELASTICSEARCH_RANK_FUSION_SOURCE),
        ),
    )
    lexical_fusion_weight: float = Field(
        default=DEFAULT_FUSION_WEIGHT,
        ge=0,
        le=MAXIMUM_FUSION_WEIGHT,
        title="Lexical weight",
        description=(
            "How much the BM25 (keyword) ranking counts in the fusion, against the semantic "
            "weight. 0 ignores it."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0.5-2",
            sources=(WEAVIATE_FUSION_SOURCE, ELASTICSEARCH_RANK_FUSION_SOURCE),
        ),
    )
    lexical_text_weight: float = Field(
        default=DEFAULT_LEXICAL_COLUMN_WEIGHT,
        ge=0,
        le=MAXIMUM_LEXICAL_COLUMN_WEIGHT,
        title="Text weight",
        description="How much a keyword match in the passage text counts. 0 ignores the text.",
        json_schema_extra=parameter_guidance(
            recommended_range="1", sources=(SQLITE_FTS5_BM25_SOURCE,)
        ),
    )
    lexical_heading_weight: float = Field(
        default=DEFAULT_LEXICAL_COLUMN_WEIGHT,
        ge=0,
        le=MAXIMUM_LEXICAL_COLUMN_WEIGHT,
        title="Heading weight",
        description=(
            "How much a keyword match in the headings above the passage counts. "
            "0 ignores the headings."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="1-3", sources=(SQLITE_FTS5_BM25_SOURCE,)
        ),
    )
    lexical_title_weight: float = Field(
        default=DEFAULT_LEXICAL_COLUMN_WEIGHT,
        ge=0,
        le=MAXIMUM_LEXICAL_COLUMN_WEIGHT,
        title="Title weight",
        description=(
            "How much a keyword match in the title of the document counts. 0 ignores the title."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="1-3", sources=(SQLITE_FTS5_BM25_SOURCE,)
        ),
    )

    @property
    def rank_fusion_config(self) -> RankFusionConfig:
        return RankFusionConfig(
            method=self.rank_fusion, smoothing_constant=self.rank_fusion_smoothing_constant
        )

    @property
    def lexical_column_weights(self) -> LexicalColumnWeights:
        return LexicalColumnWeights(
            text=self.lexical_text_weight,
            heading=self.lexical_heading_weight,
            title=self.lexical_title_weight,
        )

    @property
    def fusion_weights(self) -> tuple[float, float]:
        return (self.semantic_fusion_weight, self.lexical_fusion_weight)

    @model_validator(mode="after")
    def one_ranking_counts(self) -> Self:
        if self.semantic_fusion_weight == 0 and self.lexical_fusion_weight == 0:
            raise ValueError("give the semantic or the lexical ranking a weight above 0")
        return self

    @model_validator(mode="after")
    def one_lexical_column_counts(self) -> Self:
        column_weights = (
            self.lexical_text_weight,
            self.lexical_heading_weight,
            self.lexical_title_weight,
        )
        if all(weight == 0 for weight in column_weights):
            raise ValueError("give the text, heading or title column a BM25 weight above 0")
        return self


MAXIMUM_LIST_DEPTH = 100
LIST_DEPTH_RANGE = "0, or 20-50"
# 0 keeps the depth each architecture used before the two lists could differ.
SAME_LIST_DEPTH = 0


def _list_depth_field(
    *, title: str, list_name: str, minimum_title: str, at_least_parameter: str
) -> int:
    return Field(
        default=SAME_LIST_DEPTH,
        ge=SAME_LIST_DEPTH,
        le=MAXIMUM_LIST_DEPTH,
        title=title,
        description=(
            f"How deep the {list_name} list goes before fusion, apart from the other list. "
            f"0 uses the same depth as the other list; any other value must be at least the "
            f"{minimum_title}."
        ),
        # The console reads a minimum of 0 as an off value that the floor does not apply to.
        json_schema_extra=parameter_guidance(
            at_least_parameter=at_least_parameter,
            recommended_range=LIST_DEPTH_RANGE,
            sources=(ELASTICSEARCH_RANK_FUSION_SOURCE,),
        ),
    )


def _list_depths_cover(
    vector_depth: int, lexical_depth: int, *, minimum: int, minimum_name: str
) -> None:
    for name, depth in (
        ("vector_candidate_count", vector_depth),
        ("lexical_candidate_count", lexical_depth),
    ):
        if depth != SAME_LIST_DEPTH and depth < minimum:
            raise ValueError(f"{name} must be 0 or at least {minimum_name}")


class HybridRetrievalParameters(RankedRetrievalParameters, HybridSearchParameters):
    vector_candidate_count: int = _list_depth_field(
        title="Vector candidates",
        list_name="vector",
        minimum_title="passages per answer",
        at_least_parameter="top_k",
    )
    lexical_candidate_count: int = _list_depth_field(
        title="BM25 candidates",
        list_name="BM25",
        minimum_title="passages per answer",
        at_least_parameter="top_k",
    )

    @model_validator(mode="after")
    def list_depths_cover_answer(self) -> Self:
        _list_depths_cover(
            self.vector_candidate_count,
            self.lexical_candidate_count,
            minimum=self.top_k,
            minimum_name="top_k",
        )
        return self


class SimpleParameters(RankedRetrievalParameters):
    pass


class HybridBM25Parameters(HybridRetrievalParameters):
    retriever_candidate_count: int = Field(
        default=20,
        ge=1,
        le=100,
        title="Candidates per search",
        description=(
            "How deep the vector and BM25 lists go before fusion. Deeper lists give fusion "
            "more overlap to reward; it must be at least the passages per answer."
        ),
        json_schema_extra=parameter_guidance(
            at_least_parameter="top_k",
            recommended_range="20-50",
            sources=(ELASTICSEARCH_RANK_FUSION_SOURCE,),
        ),
    )

    @model_validator(mode="after")
    def candidates_cover_answer(self) -> Self:
        if self.retriever_candidate_count < self.top_k:
            raise ValueError("retriever_candidate_count must be at least top_k")
        return self


class RerankerKind(StrEnum):
    MODEL = "model"
    DECISION = "decision"


RERANKER_KIND_OPTIONS = (
    ParameterOption(
        value=RerankerKind.MODEL,
        label="Rerank model",
        description="The rerank model of Models: a local cross-encoder or a hosted reranker.",
    ),
    ParameterOption(
        value=RerankerKind.DECISION,
        label="Decision model",
        description="The decision model gives each passage the probability that it helps.",
    ),
)


class HybridBM25RerankParameters(HybridRetrievalParameters):
    reranker: RerankerKind = Field(
        default=RerankerKind.MODEL,
        title="Reranker",
        description=(
            "The model that scores the candidates. A rerank model is built for this task; a "
            "decision model gives a calibrated probability for each passage."
        ),
        json_schema_extra=choice_guidance(
            options=RERANKER_KIND_OPTIONS,
            recommended_range="Rerank model",
            sources=(CONTEXTUAL_RETRIEVAL_SOURCE,),
        ),
    )
    rerank_candidate_count: int = Field(
        default=20,
        ge=1,
        le=50,
        title="Candidates to rerank",
        description=(
            "Size of the hybrid pool the reranker scores. A passage cut here can never be "
            "recovered by the reranker."
        ),
        json_schema_extra=parameter_guidance(
            at_least_parameter="top_k",
            recommended_range="20-50",
            sources=(RANKLLM_SOURCE, CONTEXTUAL_RETRIEVAL_SOURCE),
        ),
    )

    @model_validator(mode="after")
    def candidates_cover_answer(self) -> Self:
        if self.rerank_candidate_count < self.top_k:
            raise ValueError("rerank_candidate_count must be at least top_k")
        return self


class EvidenceJudgeParameters(HybridRetrievalParameters):
    judge_candidate_count: int = Field(
        default=20,
        ge=1,
        le=50,
        title="Candidates to judge",
        description=(
            "Size of the hybrid pool the judge reads in one prompt. Every passage costs "
            "judge tokens, so stay near a single 20-passage window."
        ),
        json_schema_extra=parameter_guidance(
            at_least_parameter="top_k", recommended_range="20-50", sources=(RANKLLM_SOURCE,)
        ),
    )
    drop_irrelevant_passages: bool = Field(
        default=True,
        title="Drop passages judged irrelevant",
        description=(
            "Keep only passages the judge did not reject, even if fewer than the passages per "
            "answer remain. Corrective RAG discards retrievals its evaluator marks incorrect."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="on", sources=(CORRECTIVE_RAG_SOURCE,)
        ),
    )
    judge_temperature: float = Field(
        default=DEFAULT_JUDGE_TEMPERATURE,
        ge=0,
        le=MAXIMUM_TEMPERATURE,
        title="Evidence judge temperature",
        description=(
            "Sampling temperature of the evidence judge. A low value gives the same verdicts "
            "for the same passages."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0-0.3", sources=(TEMPERATURE_SOURCE,)
        ),
    )

    @model_validator(mode="after")
    def candidates_cover_answer(self) -> Self:
        if self.judge_candidate_count < self.top_k:
            raise ValueError("judge_candidate_count must be at least top_k")
        return self


class KnowledgeGraphParameters(RankedRetrievalParameters):
    seed_chunk_count: int = Field(
        default=DEFAULT_GRAPH_SEED_CHUNK_COUNT,
        ge=1,
        le=20,
        title="Seed passages per knowledge base",
        description=(
            "Vector hits whose concepts start the graph walk. They rank first, and one of the "
            "passages per answer always goes to the best neighbor, so keep this below the "
            "passages per answer to leave room for the walk."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="3-8", sources=(GRAPHRAG_CONFIG_SOURCE,)
        ),
    )
    max_hops: int = Field(
        default=DEFAULT_GRAPH_MAX_HOPS,
        ge=0,
        le=3,
        title="Maximum hops",
        description=(
            "How far the walk follows links from a seed. One hop is the common default; "
            "every extra hop multiplies the neighborhood and the noise."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="1-2", sources=(GRAPHRAG_CONFIG_SOURCE, HIPPORAG_SOURCE)
        ),
    )
    neighbor_score_decay: float = Field(
        default=DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY,
        gt=0,
        le=1,
        title="Score decay per hop",
        description=(
            "A neighbor n hops away scores the best seed score times decay to the n. "
            "0.5 matches HippoRAG 2's personalized PageRank damping."
        ),
        json_schema_extra=parameter_guidance(recommended_range="0.5", sources=(HIPPORAG_SOURCE,)),
    )

    @property
    def graph_config(self) -> GraphRetrievalConfig:
        return GraphRetrievalConfig(
            seed_chunk_count_per_knowledge_base=self.seed_chunk_count,
            max_hops=self.max_hops,
            neighbor_score_decay=self.neighbor_score_decay,
        )


class EntityGraphParameters(RankedRetrievalParameters):
    linked_fact_count: int = Field(
        default=DEFAULT_LINKED_FACT_COUNT,
        ge=1,
        le=20,
        title="Linked facts",
        description=(
            "How many facts nearest to the question can start the walk through the graph. More "
            "facts reach more documents and bring more noise."
        ),
        json_schema_extra=parameter_guidance(recommended_range="5", sources=(HIPPORAG_SOURCE,)),
    )
    fact_filter: bool = Field(
        default=True,
        title="Fact filter",
        description=(
            "A model reads the linked facts and drops the ones that do not help, before the walk. "
            "It costs one call for each search. When no fact stays, the passages come from the "
            "vector search."
        ),
        json_schema_extra=parameter_guidance(recommended_range="on", sources=(HIPPORAG_SOURCE,)),
    )
    damping: float = Field(
        default=DEFAULT_DAMPING,
        ge=0.05,
        le=0.95,
        title="Damping",
        description=(
            "The chance that the walk follows one more edge. A low value stays near the facts of "
            "the question, and a high value reaches documents that are further away."
        ),
        json_schema_extra=parameter_guidance(recommended_range="0.5", sources=(HIPPORAG_SOURCE,)),
    )
    passage_seed_weight: float = Field(
        default=DEFAULT_PASSAGE_SEED_WEIGHT,
        ge=0,
        le=1,
        title="Passage weight",
        description=(
            "How much the passages of the vector search start the walk beside the facts. At 0 "
            "only the facts start it."
        ),
        json_schema_extra=parameter_guidance(recommended_range="0.05", sources=(HIPPORAG_SOURCE,)),
    )

    @property
    def graph_config(self) -> EntityGraphRetrievalConfig:
        return EntityGraphRetrievalConfig(
            linked_fact_count=self.linked_fact_count,
            damping=self.damping,
            passage_seed_weight=self.passage_seed_weight,
            rescores_quantized=self.rescore_quantized,
        )


class AgenticParameters(AnsweringParameters, HybridSearchParameters):
    agent_turn_temperature: float = Field(
        default=DEFAULT_AGENT_TURN_TEMPERATURE,
        ge=0,
        le=MAXIMUM_TEMPERATURE,
        title="Agent turn temperature",
        description=(
            "Sampling temperature of each agent turn. A low value makes the agent pick the same "
            "tools for the same evidence."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="0-0.3", sources=(TEMPERATURE_SOURCE,)
        ),
    )
    max_iterations: int = Field(
        default=5,
        ge=1,
        le=15,
        title="Maximum agent turns",
        description=(
            "Model turns before the agent is forced to answer. Low caps stop retrieval thrash; "
            "each turn may run several tools."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="3-6",
            sources=(AGENTIC_FAILURE_MODES_SOURCE, LANGGRAPH_AGENT_LIMITS_SOURCE),
        ),
    )
    search_result_count: int = Field(
        default=DEFAULT_AGENT_SEARCH_RESULT_COUNT,
        ge=1,
        le=20,
        title="Results per search",
        description="Passages the search tool returns when the agent does not ask for a number.",
        json_schema_extra=parameter_guidance(
            recommended_range="3-10", sources=(TOP_K_TUNING_SOURCE,)
        ),
    )
    retriever_candidate_count: int = Field(
        default=DEFAULT_AGENT_SEARCH_CANDIDATE_COUNT,
        ge=1,
        le=100,
        title="Candidates per search",
        description=(
            "How deep the vector and BM25 lists of the search tool go before fusion. Deeper "
            "lists give fusion more overlap to reward; it must be at least the results per search."
        ),
        json_schema_extra=parameter_guidance(
            at_least_parameter="search_result_count",
            recommended_range="20-50",
            sources=(ELASTICSEARCH_RANK_FUSION_SOURCE,),
        ),
    )
    vector_candidate_count: int = _list_depth_field(
        title="Vector candidates",
        list_name="vector",
        minimum_title="results per search",
        at_least_parameter="search_result_count",
    )
    lexical_candidate_count: int = _list_depth_field(
        title="BM25 candidates",
        list_name="BM25",
        minimum_title="results per search",
        at_least_parameter="search_result_count",
    )
    max_tool_result_characters: int = Field(
        default=DEFAULT_AGENT_MAX_TOOL_RESULT_CHARACTERS,
        ge=500,
        le=20000,
        title="Characters per tool result",
        description=(
            "Each tool result is cut to this length before it enters the agent's context, "
            "which keeps long concepts from bloating every later turn."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="2000-8000", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
        ),
    )
    read_document_tool: bool = Field(
        default=True,
        title="Read whole documents",
        description=(
            "Lets the agent read the full text of an original document named in a chunk "
            "breadcrumb. It works only on an index built with breadcrumbs."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="on", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
        ),
    )
    query_table_tool: bool = Field(
        default=True,
        title="Query tables with SQL",
        description=(
            "Lets the agent run one read-only SQL query on a CSV or Excel table. "
            "It works only when the knowledge base stores tables."
        ),
        json_schema_extra=parameter_guidance(
            recommended_range="on", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
        ),
    )
    max_query_rows: int = Field(
        default=DEFAULT_AGENT_MAX_QUERY_ROWS,
        ge=1,
        le=MAXIMUM_QUERY_ROWS,
        title="Rows per table query",
        description="A table query returns at most this many rows to the agent.",
        json_schema_extra=parameter_guidance(
            recommended_range="20-100", sources=(AGENTIC_FAILURE_MODES_SOURCE,)
        ),
    )

    @model_validator(mode="after")
    def candidates_cover_results(self) -> Self:
        if self.retriever_candidate_count < self.search_result_count:
            raise ValueError("retriever_candidate_count must be at least search_result_count")
        _list_depths_cover(
            self.vector_candidate_count,
            self.lexical_candidate_count,
            minimum=self.search_result_count,
            minimum_name="search_result_count",
        )
        return self


STRATEGY_PARAMETER_MODELS: Mapping[StrategyName, type[StrategyParameters]] = {
    "simple": SimpleParameters,
    "hybrid_bm25": HybridBM25Parameters,
    "hybrid_bm25_rerank": HybridBM25RerankParameters,
    "evidence_judge": EvidenceJudgeParameters,
    "knowledge_graph": KnowledgeGraphParameters,
    "entity_graph": EntityGraphParameters,
    "agentic": AgenticParameters,
}

_raw_parameter_set_adapter = TypeAdapter(dict[str, object])

# Only describes the wire shape: one typed property per strategy.
_STRATEGY_PARAMETER_SET_SHAPE = core_schema.typed_dict_schema(
    {
        strategy: core_schema.typed_dict_field(
            core_schema.with_default_schema(
                parameters_model.__pydantic_core_schema__, default=parameters_model()
            )
        )
        for strategy, parameters_model in STRATEGY_PARAMETER_MODELS.items()
    },
    extra_behavior="forbid",
)


def _without_retired_parameters(raw_parameters: object) -> object:
    if not isinstance(raw_parameters, dict):
        return raw_parameters
    named_parameters = _raw_parameter_set_adapter.validate_python(raw_parameters)
    return {
        name: parameter_value
        for name, parameter_value in named_parameters.items()
        if name not in RETIRED_PARAMETER_NAMES
    }


def _validated_parameters(strategy: StrategyName, raw_parameters: object) -> StrategyParameters:
    try:
        return STRATEGY_PARAMETER_MODELS[strategy].model_validate(
            _without_retired_parameters(raw_parameters)
        )
    except ValidationError as error:
        raise ValidationError.from_exception_data(
            error.title,
            [
                InitErrorDetails(
                    type=line_error["type"],
                    loc=(strategy, *line_error["loc"]),
                    input=line_error["input"],
                    ctx=line_error.get("ctx", {}),
                )
                for line_error in error.errors()
            ],
        ) from error


class StrategyParameterSet(RootModel[dict[StrategyName, SerializeAsAny[StrategyParameters]]]):
    model_config = ConfigDict(frozen=True)
    root: dict[StrategyName, SerializeAsAny[StrategyParameters]] = Field(
        default_factory=dict[StrategyName, SerializeAsAny[StrategyParameters]]
    )

    @model_validator(mode="before")
    @classmethod
    def parse_each_strategy(cls, raw_parameter_set: object) -> dict[str, object]:
        raw_parameters_by_strategy = (
            {}
            if raw_parameter_set is PydanticUndefined
            else _raw_parameter_set_adapter.validate_python(raw_parameter_set)
        )
        unknown_strategies = {
            strategy: parameters
            for strategy, parameters in raw_parameters_by_strategy.items()
            if strategy not in STRATEGY_PARAMETER_MODELS and strategy not in RETIRED_STRATEGY_NAMES
        }
        return {
            **{
                strategy: _validated_parameters(
                    strategy, raw_parameters_by_strategy.get(strategy, {})
                )
                for strategy in STRATEGY_PARAMETER_MODELS
            },
            **unknown_strategies,
        }

    def parameters_of(self, strategy: StrategyName) -> StrategyParameters:
        return self.root[strategy]

    @override
    def __hash__(self) -> int:
        return hash(tuple(self.root.items()))

    @classmethod
    @override
    def __get_pydantic_json_schema__(
        cls, core_schema: CoreSchema, handler: GetJsonSchemaHandler
    ) -> JsonSchemaValue:
        return {**handler(_STRATEGY_PARAMETER_SET_SHAPE), "title": cls.__name__}


class StrategyParameterCatalog(FrozenModel):
    strategy: StrategyName
    label: str
    short_label: str
    description: str
    pipeline: list[list[PipelineStageSpec]]
    parameters: list[ParameterSpec]
    enrichment_techniques: list[EnrichmentTechnique] = Field(
        default_factory=list[EnrichmentTechnique]
    )
    available: bool = True
    unavailable_reason: str | None = None


class RAGQuery(FrozenModel):
    query: str = Field(min_length=1, max_length=MAXIMUM_QUESTION_CHARACTERS)
    strategy: StrategyName
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    index_id: str = DEFAULT_INDEX_ID
    parameters: StrategyParameterSet = StrategyParameterSet()
    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
    concept_filter: ConceptFilter | None = None
    answer_approach: AnswerApproach | None = None


class TraceStep(FrozenModel):
    step: str
    detail: JsonObject = Field(default_factory=dict)
    latency_ms: float


class ProviderProvenance(FrozenModel):
    role: str
    connection_id: str
    provider_type: str
    model: str
    via_fallback: bool = False


class EnrichmentSummary(FrozenModel):
    search_queries: tuple[str, ...]
    root_folders: tuple[str, ...] = ()
    route_widened: bool = False
    steps: tuple[EnrichmentStep, ...] = ()

    @classmethod
    def of(cls, outcome: EnrichmentOutcome, *, route_widened: bool) -> "EnrichmentSummary":
        return cls(
            search_queries=outcome.plan.search_queries,
            root_folders=outcome.plan.root_folders,
            route_widened=route_widened,
            steps=outcome.steps,
        )


AUDIT_TEXT_CHARACTERS = 400
MAXIMUM_AUDIT_PASSAGES = 64

AuditStageKind = Literal[
    "query",
    "facts",
    "retrieve",
    "fuse",
    "graph",
    "rerank",
    "select",
    "tool_call",
    "prompt",
    "answer",
]
AuditDropReason = Literal["cut_by_top_k", "below_minimum_score", "judged_irrelevant", "same_parent"]


class AuditInputRank(FrozenModel):
    step: str
    rank: int = Field(ge=1)


class AuditPassage(FrozenModel):
    chunk_id: str
    concept_path: str
    rank: int = Field(ge=1)
    previous_rank: int | None = None
    # The rank the passage had in each list that a fusion merged.
    input_ranks: tuple[AuditInputRank, ...] = ()
    score: float | None = None
    kept: bool
    text: str


class AuditDrop(FrozenModel):
    chunk_id: str
    concept_path: str
    reason: AuditDropReason
    score: float | None = None
    detail: str | None = None


class AuditFact(FrozenModel):
    """A fact of the entity graph that a step read, and whether it passed the fact on."""

    text: str
    score: float | None = None
    kept: bool


class AuditStage(FrozenModel):
    kind: AuditStageKind
    step: str
    latency_ms: float | None = None
    # Stages of one parallel group ran at the same time; the stage after them merges them.
    parallel_group: int | None = None
    model: str | None = None
    usage: ModelUsage | None = None
    input_queries: tuple[str, ...] = ()
    search_queries: tuple[str, ...] = ()
    root_folders: tuple[str, ...] = ()
    facts: tuple[AuditFact, ...] = ()
    passages: tuple[AuditPassage, ...] = ()
    dropped: tuple[AuditDrop, ...] = ()
    prompt: SentPrompt | None = None
    tool_arguments: JsonObject | None = None
    answer: str | None = None
    cited_chunk_ids: tuple[str, ...] = ()
    note: str | None = None


class RAGResult(FrozenModel):
    strategy: StrategyName
    query: str
    knowledge_base_ids: tuple[str, ...]
    index_id: str = DEFAULT_INDEX_ID
    answer: str
    # What the answer model could read, best first; the rank metrics read it.
    chunks: tuple[RetrievedChunk, ...]
    # What an agent read with a tool other than search: concepts, documents, table queries.
    tool_reads: tuple[RetrievedChunk, ...] = ()
    trace: tuple[TraceStep, ...]
    token_usage: TokenUsage
    latency_ms: float
    latency_breakdown: dict[LatencyComponent, float] = Field(
        default_factory=dict[LatencyComponent, float]
    )
    model: str
    prompt_versions: dict[str, str] = Field(default_factory=dict[str, str])
    enrichment: EnrichmentSummary | None = None
    providers_used: tuple[ProviderProvenance, ...] = ()
    created_at: datetime
    trace_id: str | None = None
    audit: tuple[AuditStage, ...] = ()
    # True when no passage reached the answer model, so the answer cannot rest on evidence.
    refused: bool = False
    # One line per rerank stage that kept the original order because the reranker failed.
    fallbacks: tuple[str, ...] = ()

    def passages_read(self) -> tuple[RetrievedChunk, ...]:
        """Every passage the answer model read: the ranked chunks, then the tool reads."""
        return (*self.chunks, *self.tool_reads)


class ContextSelection(FrozenModel):
    passages: tuple[RetrievedChunk, ...]
    results: tuple[SelectionResult, ...]
    cut_by_top_k: tuple[RetrievedChunk, ...] = ()
    same_parent: tuple[RetrievedChunk, ...] = ()
    # Every survivor in the order of the diversifier; empty when the contender has none.
    diversified: tuple[RetrievedChunk, ...] = ()


class StrategyOutcome(FrozenModel):
    answer: str
    chunks: tuple[RetrievedChunk, ...]
    refused: bool = False
    tool_reads: tuple[RetrievedChunk, ...] = ()
