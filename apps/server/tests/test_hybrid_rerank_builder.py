from dataclasses import replace

import pytest

from ragson_sdk.strategies.errors import StrategyUnavailableError
from ragson_sdk.strategies.schemas import RerankerKind
from ragson_server.application.strategies.builders.hybrid_bm25_rerank import chosen_reranker
from tests.conftest import build_harness


def test_a_missing_rerank_model_makes_only_the_model_choice_unavailable(tmp_path):
    without_rerank_model = replace(build_harness(tmp_path / "kbs").components, reranker=None)

    with pytest.raises(StrategyUnavailableError, match="no rerank model ready"):
        chosen_reranker(RerankerKind.MODEL, without_rerank_model)
    assert chosen_reranker(RerankerKind.DECISION, without_rerank_model) is (
        without_rerank_model.decision_reranker
    )
