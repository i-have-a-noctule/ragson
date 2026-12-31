from collections.abc import Mapping

from ragson_sdk.strategies.catalog import STRATEGY_CLASSES
from ragson_sdk.strategies.schemas import STRATEGY_PARAMETER_MODELS, StrategyName
from ragson_server.application.strategies.builders.base import StrategyBuilder
from ragson_server.application.strategies.builders.entity_graph import (
    EntityGraphStrategyBuilder,
)
from ragson_server.application.strategies.builders.evidence_judge import (
    EvidenceJudgeStrategyBuilder,
)
from ragson_server.application.strategies.builders.hybrid_bm25 import HybridBM25StrategyBuilder
from ragson_server.application.strategies.builders.hybrid_bm25_rerank import (
    HybridBM25RerankStrategyBuilder,
)
from ragson_server.application.strategies.builders.just_grep import JustGrepStrategyBuilder
from ragson_server.application.strategies.builders.knowledge_graph import (
    KnowledgeGraphStrategyBuilder,
)
from ragson_server.application.strategies.builders.simple import SimpleStrategyBuilder
from ragson_server.application.strategies.errors import StrategyRegistriesDisagreeError

STRATEGY_BUILDERS: Mapping[StrategyName, StrategyBuilder] = {
    builder.strategy: builder
    for builder in (
        SimpleStrategyBuilder(),
        HybridBM25StrategyBuilder(),
        HybridBM25RerankStrategyBuilder(),
        EvidenceJudgeStrategyBuilder(),
        KnowledgeGraphStrategyBuilder(),
        EntityGraphStrategyBuilder(),
        JustGrepStrategyBuilder(),
    )
}


def ensure_registries_agree() -> None:
    registries: Mapping[str, frozenset[StrategyName]] = {
        "strategy classes": frozenset(STRATEGY_CLASSES),
        "parameter models": frozenset(STRATEGY_PARAMETER_MODELS),
        "strategy builders": frozenset(STRATEGY_BUILDERS),
    }
    every_strategy = frozenset[StrategyName]().union(*registries.values())
    missing_by_registry = {
        registry: sorted(every_strategy - strategies)
        for registry, strategies in registries.items()
        if strategies != every_strategy
    }
    if missing_by_registry:
        raise StrategyRegistriesDisagreeError(missing_by_registry=missing_by_registry)
