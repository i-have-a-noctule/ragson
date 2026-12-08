from collections.abc import Sequence
from typing import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

MAXIMUM_PASSAGE_CHARACTERS = 800
PASSAGE_SEPARATOR = "\n\n"
MINIMUM_RELEVANT_SCORE = 5

SCORE_ANCHORS = """Score each passage from 0 to 10 for how well it answers the query:
- 10: answers the query directly.
- 7: holds part of the answer.
- 3: same topic, but no answer.
- 0: not related.
Use the numbers between the anchors for passages between them."""

RERANK_INSTRUCTION = f"""You are a relevance assessor for a retrieval system.
{SCORE_ANCHORS}
Return exactly one entry for each passage. The id is the number of the passage in the list.
Respond ONLY with a JSON array: [{{"id": <passage number>, "score": <0-10>}}]. No prose."""

EVIDENCE_JUDGE_INSTRUCTION = f"""You are a strict evidence judge for a retrieval system.
{SCORE_ANCHORS}
Then apply these trust rules to the attributes shown for each passage:
- A deprecated or stale passage gets at most 4, unless no current passage covers the topic.
- An unverified passage gets 2 points less, with 0 as the minimum.
The verdict is "relevant" when the score is {MINIMUM_RELEVANT_SCORE} or more, else "irrelevant".
Return exactly one entry for each passage, with the fields in this order:
[{{"id": "<passage id>", "reason": "<at most 12 words>",
  "verdict": "relevant" | "irrelevant", "score": <0-10>}}]
Respond ONLY with the JSON array. No prose."""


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


def chunk_ids_by_passage_number(request: PassagePromptRequest) -> dict[int, str]:
    return {passage.passage_number: passage.chunk_id for passage in request.passages}


def _rendered_passages(request: PassagePromptRequest, passage_headings: Sequence[str]) -> str:
    passages = PASSAGE_SEPARATOR.join(
        f"{heading}\n{passage.text[:MAXIMUM_PASSAGE_CHARACTERS]}"
        for heading, passage in zip(passage_headings, request.passages, strict=True)
    )
    return f"Query: {request.query}\n\nPassages:\n{passages}"


class LLMListwiseRerankPrompt(Prompt):
    name = PromptName.RERANK_LLM_LISTWISE

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return RERANK_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = PassagePromptRequest.model_validate(request)
        return _rendered_passages(
            prompt_request,
            [
                f"{passage.passage_number}. ({passage.concept_path})"
                for passage in prompt_request.passages
            ],
        )


class EvidenceJudgePrompt(Prompt):
    name = PromptName.RERANK_EVIDENCE_JUDGE
    shows_date = True

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return EVIDENCE_JUDGE_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = PassagePromptRequest.model_validate(request)
        return _rendered_passages(
            prompt_request,
            [
                f"{passage.passage_number}. [id: {passage.chunk_id}] ({passage.concept_path}) "
                f"trust={passage.trust_tier} status={passage.status} stale={passage.is_stale}"
                for passage in prompt_request.passages
            ],
        )
