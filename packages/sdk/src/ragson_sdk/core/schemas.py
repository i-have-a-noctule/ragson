from collections.abc import Iterable
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue

DEFAULT_INDEX_ID = "default"
# A longer question is not a question; the cap also bounds the BM25 query and the prompts.
MAXIMUM_QUESTION_CHARACTERS = 4000

Score = Annotated[float, Field(ge=0.0, le=1.0)]
JsonObject = dict[str, JsonValue]

LatencyComponent = Literal[
    "query_embedding",
    "vector_search",
    "vector_fetch",
    "document_fetch",
    "lexical_search",
    "graph_traversal",
    "fact_search",
    "fact_filter",
    "graph_ranking",
    "candidate_ranking",
    "passage_diversity",
    "query_enrichment",
    "reranking",
    "agent_reasoning",
    "tool_read",
    "answer_generation",
]


class FrozenModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ModelUsage(FrozenModel):
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    cached_prompt_tokens: int = Field(default=0, ge=0)
    cost_usd: float | None = None
    # The API price of calls that a subscription pays for: the user is not charged this amount.
    cost_is_estimated: bool = False
    calls: int = Field(default=0, ge=0)

    @property
    def used_tokens(self) -> bool:
        return self.prompt_tokens > 0 or self.completion_tokens > 0

    def plus(self, other: "ModelUsage") -> "ModelUsage":
        return ModelUsage(
            prompt_tokens=self.prompt_tokens + other.prompt_tokens,
            completion_tokens=self.completion_tokens + other.completion_tokens,
            cached_prompt_tokens=self.cached_prompt_tokens + other.cached_prompt_tokens,
            cost_usd=_summed_cost(self, other),
            cost_is_estimated=self.cost_is_estimated or other.cost_is_estimated,
            calls=self.calls + other.calls,
        )


def _first_known(*rates: float | None) -> float | None:
    return next((rate for rate in rates if rate is not None), None)


class ModelPrice(FrozenModel):
    """The rates a user typed. A missing rate is unknown, never free."""

    input_cost_per_token: float | None = Field(default=None, ge=0)
    output_cost_per_token: float | None = Field(default=None, ge=0)
    cache_read_cost_per_token: float | None = Field(default=None, ge=0)
    cache_write_cost_per_token: float | None = Field(default=None, ge=0)

    def cost_usd(
        self,
        *,
        prompt_tokens: int,
        completion_tokens: int,
        cache_read_tokens: int = 0,
        cache_write_tokens: int = 0,
    ) -> float | None:
        """None when a needed rate is missing. prompt_tokens includes both kinds of cache tokens."""
        cache_read_rate = _first_known(self.cache_read_cost_per_token, self.input_cost_per_token)
        cache_write_rate = _first_known(self.cache_write_cost_per_token, self.input_cost_per_token)
        uncached_tokens = max(prompt_tokens - cache_read_tokens - cache_write_tokens, 0)
        total = 0.0
        for tokens, rate in (
            (uncached_tokens, self.input_cost_per_token),
            (cache_read_tokens, cache_read_rate),
            (cache_write_tokens, cache_write_rate),
            (completion_tokens, self.output_cost_per_token),
        ):
            if tokens == 0:
                continue
            if rate is None:
                return None
            total += tokens * rate
        return total


class TokenUsage(FrozenModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cached_prompt_tokens: int = 0
    model_calls: int = 0
    cost_usd: float | None = None
    cost_is_estimated: bool = False


def summed_usage(usages: Iterable[ModelUsage]) -> ModelUsage:
    total = ModelUsage()
    for usage in usages:
        total = total.plus(usage)
    return total


def _has_unknown_cost(usage: ModelUsage) -> bool:
    return usage.cost_usd is None and (usage.used_tokens or usage.calls > 0)


def _summed_cost(first: ModelUsage, second: ModelUsage) -> float | None:
    if _has_unknown_cost(first) or _has_unknown_cost(second):
        return None
    known_costs = [usage.cost_usd for usage in (first, second) if usage.cost_usd is not None]
    return sum(known_costs) if known_costs else None
