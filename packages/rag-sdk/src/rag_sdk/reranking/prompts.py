from collections.abc import Sequence

from typing_extensions import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

MAXIMUM_PASSAGE_CHARACTERS = 800
PASSAGE_SEPARATOR = "\n\n"

RERANK_INSTRUCTION = """You are a relevance assessor for a retrieval system.
Score each passage from 0 (irrelevant) to 10 (highly relevant) for answering the user query.
Respond ONLY with a JSON array: [{"id": "<passage id>", "score": <0-10>}]. No prose."""

EVIDENCE_JUDGE_INSTRUCTION = """You are a strict evidence judge for a retrieval system.
For each passage, weigh: relevance to the query, trust tier, status, and staleness
(all shown per passage). Unverified, deprecated, or stale passages need much stronger
topical relevance to survive.
Respond ONLY with a JSON array, one entry per passage:
[{"id": "<passage id>", "score": <0-10>,
  "verdict": "relevant" | "irrelevant", "reason": "<one sentence>"}]
No prose."""


class PassageForPrompt(FrozenModel):
    passage_number: int
    chunk_id: str
    concept_path: str
    text: str
    trust_tier: str
    status: str
    is_stale: bool


class PassagePromptRequest(FrozenModel):
    query: str
    passages: tuple[PassageForPrompt, ...]


def passage_prompt_request(query: str, chunks: Sequence[RetrievedChunk]) -> PassagePromptRequest:
    return PassagePromptRequest(
        query=query,
        passages=tuple(
            PassageForPrompt(
                passage_number=passage_number,
                chunk_id=chunk.chunk_id,
                concept_path=chunk.concept_path,
                text=chunk.text,
                trust_tier=chunk.concept.trust_tier,
                status=chunk.concept.status,
                is_stale=chunk.concept.is_stale,
            )
            for passage_number, chunk in enumerate(chunks, start=1)
        ),
    )


def _passage_attributes(passage: PassageForPrompt) -> str:
    return f" trust={passage.trust_tier} status={passage.status} stale={passage.is_stale}"


def _render_passages(
    passages: Sequence[PassageForPrompt], *, include_evidence_attributes: bool
) -> str:
    return PASSAGE_SEPARATOR.join(
        f"{passage.passage_number}. [id: {passage.chunk_id}] ({passage.concept_path})"
        f"{_passage_attributes(passage) if include_evidence_attributes else ''}\n"
        f"{passage.text[:MAXIMUM_PASSAGE_CHARACTERS]}"
        for passage in passages
    )


def _rendered_passages(request: PassagePromptRequest, *, include_evidence_attributes: bool) -> str:
    passages = _render_passages(
        request.passages, include_evidence_attributes=include_evidence_attributes
    )
    return f"Query: {request.query}\n\nPassages:\n{passages}"


class LLMListwiseRerankPrompt(Prompt):
    name = PromptName.RERANK_LLM_LISTWISE

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = PassagePromptRequest.model_validate(request)
        passages = _rendered_passages(prompt_request, include_evidence_attributes=False)
        return f"{RERANK_INSTRUCTION}\n\n{passages}"


class EvidenceJudgePrompt(Prompt):
    name = PromptName.RERANK_EVIDENCE_JUDGE

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = PassagePromptRequest.model_validate(request)
        passages = _rendered_passages(prompt_request, include_evidence_attributes=True)
        return f"{EVIDENCE_JUDGE_INSTRUCTION}\n\n{passages}"
