import json
from datetime import UTC, datetime, timedelta
from typing import override

from ragson_sdk.chunks.schemas import ConceptAttributes, RetrievedChunk
from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.decisions.errors import DecisionRequestError
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult
from ragson_sdk.reranking.prompts import passage_prompt_request
from ragson_sdk.reranking.rerankers.decision import DecisionReranker
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.reranking.schemas import MAXIMUM_LLM_RELEVANCE_SCORE, RerankRequest, RerankStatus
from ragson_sdk.testing.decisions import FakeDecisionModel
from ragson_sdk.testing.language_models import PASSAGE_ID_PATTERN, FakeLanguageModel

JUDGE_USAGE = ModelUsage(prompt_tokens=40, completion_tokens=12)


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


class FixedJudge(FakeLanguageModel):
    def __init__(self, judgments: list[dict[str, str | float]]) -> None:
        super().__init__()
        self._content = json.dumps(judgments)

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        return CompletionResult(content=self._content, usage=JUDGE_USAGE)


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
    assert result.chunks[0].signals.evidence_verdict == "relevant"
    assert result.chunks[0].signals.evidence_reason == ""
    assert result.chunks[0].signals.retrieval_score == 0.5


async def test_evidence_judge_derives_the_verdict_from_the_score():
    judge = FixedJudge(
        [
            {"id": "c1", "reason": "answers it", "score": 5},
            {"id": "c2", "reason": "same topic", "score": 4.9},
        ]
    )

    result = await EvidenceJudgeReranker(judge_language_model=judge).rerank(
        rerank_request([make_chunk("c1"), make_chunk("c2")], top_k=2)
    )

    verdicts = {chunk.chunk_id: chunk.signals.evidence_verdict for chunk in result.chunks}
    assert verdicts == {"c1": "relevant", "c2": "irrelevant"}


async def test_evidence_judge_falls_back_when_a_passage_is_not_judged():
    chunks = [make_chunk("c1"), make_chunk("c2"), make_chunk("c3")]
    partial_judges = (
        FixedJudge([{"id": "c1", "score": 9}, {"id": "c2", "score": 8}]),
        FixedJudge(
            [
                {"id": "c1", "score": 9},
                {"id": "c2", "score": 8},
                {"id": "c3", "score": 7},
                {"id": "c9", "score": 6},
            ]
        ),
    )

    for judge in partial_judges:
        result = await EvidenceJudgeReranker(judge_language_model=judge).rerank(
            rerank_request(chunks, top_k=3)
        )

        assert result.status is RerankStatus.FALLBACK
        assert result.usage == JUDGE_USAGE
        assert [chunk.chunk_id for chunk in result.chunks] == ["c1", "c2", "c3"]
        assert all(chunk.signals.evidence_verdict is None for chunk in result.chunks)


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


def test_the_judge_prompt_decides_staleness_when_it_is_built():
    now = datetime.now(UTC)
    expired = make_chunk("expired").model_copy(
        update={"concept": ConceptAttributes(stale_after=now - timedelta(days=1), is_stale=False)}
    )
    renewed = make_chunk("renewed").model_copy(
        update={"concept": ConceptAttributes(stale_after=now + timedelta(days=1), is_stale=True)}
    )

    prompt_request = passage_prompt_request("query", [expired, renewed])

    assert [passage.is_stale for passage in prompt_request.passages] == [True, False]


def test_a_score_tie_keeps_the_order_the_chunks_came_in():
    chunks = [make_chunk("zeta", score=0.7), make_chunk("alpha", score=0.7), make_chunk("mid", 0.9)]

    assert [chunk.chunk_id for chunk in ranked_by_relevance(chunks)] == ["mid", "zeta", "alpha"]
