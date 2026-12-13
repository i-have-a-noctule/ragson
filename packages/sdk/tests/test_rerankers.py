import json
from typing import override

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.decisions.errors import DecisionRequestError
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.reranking.schemas import MAXIMUM_LLM_RELEVANCE_SCORE, RerankRequest, RerankStatus
from ragson_sdk.testing.decisions import FakeDecisionModel
from ragson_sdk.testing.language_models import PASSAGE_ID_PATTERN, FakeLanguageModel


class DescendingScoreJudge(FakeLanguageModel):
    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        user_content = next(
            message.content or "" for message in request.messages if message.role == "user"
        )
        passage_ids = PASSAGE_ID_PATTERN.findall(user_content)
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
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content="I refuse to answer in JSON")


class NullScoreJudge(FakeLanguageModel):
    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content='[{"id": "c1", "score": null}]')


class UnreachableJudge(FakeLanguageModel):
    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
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


async def test_evidence_judge_falls_back_on_unusable_output():
    chunks = [make_chunk("c1"), make_chunk("c2"), make_chunk("c3")]

    for judge in (ProseJudge(), NullScoreJudge(), UnreachableJudge()):
        result = await EvidenceJudgeReranker(judge_language_model=judge).rerank(
            rerank_request(chunks, top_k=2)
        )

        assert result.status is RerankStatus.FALLBACK
        assert result.error
        assert [chunk.chunk_id for chunk in result.chunks] == ["c1", "c2"]
        assert all(chunk.signals.ranking_fallback for chunk in result.chunks)


async def test_evidence_judge_writes_verdict_signals():
    reranker = EvidenceJudgeReranker(judge_language_model=DescendingScoreJudge())

    result = await reranker.rerank(rerank_request([make_chunk("c1"), make_chunk("c2")], top_k=2))

    assert [chunk.chunk_id for chunk in result.chunks] == ["c1", "c2"]
    assert result.chunks[0].signals.evidence_verdict == "unjudged"
    assert result.chunks[0].signals.evidence_reason == ""
    assert result.chunks[0].signals.retrieval_score == 0.5


async def test_evidence_judge_falls_back_and_handles_empty_candidates():
    chunks = [make_chunk("c1"), make_chunk("c2")]

    result = await EvidenceJudgeReranker(judge_language_model=ProseJudge()).rerank(
        rerank_request(chunks, top_k=1)
    )

    assert result.status is RerankStatus.FALLBACK
    assert [chunk.chunk_id for chunk in result.chunks] == ["c1"]
    assert result.chunks[0].signals.ranking_fallback is True
    empty_judge = await EvidenceJudgeReranker(judge_language_model=DescendingScoreJudge()).rerank(
        rerank_request([], top_k=3)
    )
    assert empty_judge.chunks == ()


async def test_decision_reranker_orders_by_probability_in_one_call():
    decision_model = FakeDecisionModel(probabilities={"passage_1": 0.2, "passage_2": 0.9})
    chunks = [make_chunk("c1", score=0.9), make_chunk("c2", score=0.1)]

    result = await DecisionReranker(decision_model=decision_model).rerank(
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


async def test_decision_reranker_falls_back_when_the_decision_fails():
    decision_model = FakeDecisionModel(failure=DecisionRequestError("provider unreachable"))
    chunks = [make_chunk("c1"), make_chunk("c2")]

    result = await DecisionReranker(decision_model=decision_model).rerank(
        rerank_request(chunks, top_k=1)
    )

    assert result.status is RerankStatus.FALLBACK
    assert [chunk.chunk_id for chunk in result.chunks] == ["c1"]
    assert result.chunks[0].signals.ranking_fallback is True
