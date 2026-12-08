import json
from typing import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.decisions.errors import DecisionRequestError
from rag_sdk.language_models.errors import LanguageModelRequestError
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult
from rag_sdk.reranking.rerankers.decision import DecisionReranker
from rag_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from rag_sdk.reranking.rerankers.llm_listwise import LLMListwiseReranker
from rag_sdk.reranking.schemas import MAXIMUM_LLM_RELEVANCE_SCORE, RerankRequest, RerankStatus
from rag_sdk.testing.decisions import FakeDecisionModel
from rag_sdk.testing.language_models import (
    PASSAGE_ID_PATTERN,
    PASSAGE_NUMBER_PATTERN,
    FakeLanguageModel,
)


class DescendingScoreJudge(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        user_content = next(
            message.content or "" for message in request.messages if message.role == "user"
        )
        passage_ids: list[str | int] = [
            *PASSAGE_ID_PATTERN.findall(user_content),
            *(int(number) for number in PASSAGE_NUMBER_PATTERN.findall(user_content)),
        ]
        return CompletionResult(
            content=json.dumps(
                [
                    {"id": passage_id, "score": MAXIMUM_LLM_RELEVANCE_SCORE - position}
                    for position, passage_id in enumerate(passage_ids)
                ]
            )
        )


class ProseJudge(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content="I refuse to answer in JSON")


class NullScoreJudge(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content='[{"id": "c1", "score": null}]')


class UnreachableJudge(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelRequestError("provider unreachable")


def make_chunk(chunk_id: str, score: float = 0.5) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo_kb",
        concept_path=f"concepts/{chunk_id}.md",
        ordinal=0,
        text=f"text for {chunk_id}",
        content_hash=chunk_id,
        score=score,
    )


def rerank_request(chunks: list[RetrievedChunk], top_k: int) -> RerankRequest:
    return RerankRequest(query="query", chunks=tuple(chunks), top_k=top_k)


def test_listwise_reranker_orders_by_reported_score():
    reranker = LLMListwiseReranker(language_model=DescendingScoreJudge())
    chunks = [make_chunk("c1", score=0.1), make_chunk("c2", score=0.9)]

    result = reranker.rerank(rerank_request(chunks, top_k=2))

    assert result.status is RerankStatus.RERANKED
    assert [chunk.chunk_id for chunk in result.chunks] == ["c1", "c2"]
    assert result.chunks[0].score == 1.0
    assert result.chunks[0].signals.retrieval_score == 0.1
    assert all(0.0 <= chunk.score <= 1.0 for chunk in result.candidates)


def test_listwise_reranker_falls_back_on_unusable_output():
    chunks = [make_chunk("c1"), make_chunk("c2"), make_chunk("c3")]

    for judge in (ProseJudge(), NullScoreJudge(), UnreachableJudge()):
        result = LLMListwiseReranker(language_model=judge).rerank(rerank_request(chunks, top_k=2))

        assert result.status is RerankStatus.FALLBACK
        assert result.error
        assert [chunk.chunk_id for chunk in result.chunks] == ["c1", "c2"]
        assert all(chunk.signals.ranking_fallback for chunk in result.chunks)


def test_evidence_judge_writes_verdict_signals():
    reranker = EvidenceJudgeReranker(judge_language_model=DescendingScoreJudge())

    result = reranker.rerank(rerank_request([make_chunk("c1"), make_chunk("c2")], top_k=2))

    assert [chunk.chunk_id for chunk in result.chunks] == ["c1", "c2"]
    assert result.chunks[0].signals.evidence_verdict == "unjudged"
    assert result.chunks[0].signals.evidence_reason == ""
    assert result.chunks[0].signals.retrieval_score == 0.5


def test_evidence_judge_falls_back_and_handles_empty_candidates():
    chunks = [make_chunk("c1"), make_chunk("c2")]

    result = EvidenceJudgeReranker(judge_language_model=ProseJudge()).rerank(
        rerank_request(chunks, top_k=1)
    )

    assert result.status is RerankStatus.FALLBACK
    assert [chunk.chunk_id for chunk in result.chunks] == ["c1"]
    assert result.chunks[0].signals.ranking_fallback is True
    empty_listwise = LLMListwiseReranker(language_model=DescendingScoreJudge()).rerank(
        rerank_request([], top_k=3)
    )
    empty_judge = EvidenceJudgeReranker(judge_language_model=DescendingScoreJudge()).rerank(
        rerank_request([], top_k=3)
    )
    assert empty_listwise.chunks == ()
    assert empty_judge.chunks == ()


class OutOfRangeNumberJudge(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(
            content=json.dumps([{"id": 2, "score": 10}, {"id": 9, "score": 10}])
        )


def test_listwise_reranker_maps_passage_numbers_back_to_chunks():
    reranker = LLMListwiseReranker(language_model=OutOfRangeNumberJudge())
    chunks = [make_chunk("c1", score=0.9), make_chunk("c2", score=0.1)]

    result = reranker.rerank(rerank_request(chunks, top_k=2))

    assert result.status is RerankStatus.RERANKED
    assert [chunk.chunk_id for chunk in result.chunks] == ["c2", "c1"]


def test_decision_reranker_orders_by_probability_in_one_call():
    decision_model = FakeDecisionModel(probabilities={"passage_1": 0.2, "passage_2": 0.9})
    chunks = [make_chunk("c1", score=0.9), make_chunk("c2", score=0.1)]

    result = DecisionReranker(decision_model=decision_model).rerank(
        rerank_request(chunks, top_k=2)
    )

    assert result.status is RerankStatus.RERANKED
    assert [chunk.chunk_id for chunk in result.chunks] == ["c2", "c1"]
    assert [chunk.score for chunk in result.chunks] == [0.9, 0.2]
    assert len(decision_model.requests) == 1
    assert decision_model.requests[0].context == {
        "query": "query",
        "passage_1": "text for c1",
        "passage_2": "text for c2",
    }


def test_decision_reranker_falls_back_when_the_decision_fails():
    decision_model = FakeDecisionModel(failure=DecisionRequestError("provider unreachable"))
    chunks = [make_chunk("c1"), make_chunk("c2")]

    result = DecisionReranker(decision_model=decision_model).rerank(
        rerank_request(chunks, top_k=1)
    )

    assert result.status is RerankStatus.FALLBACK
    assert [chunk.chunk_id for chunk in result.chunks] == ["c1"]
    assert result.chunks[0].signals.ranking_fallback is True
