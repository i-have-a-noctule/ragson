from typing import override

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.prompts.schemas import PromptName
from ragson_server.agents.testset_generation.schemas import (
    UNANSWERABLE_EXPECTED_ANSWER,
    CaseWritingPromptRequest,
    KnowledgeBaseProfile,
    SeedSet,
    TestPlanPromptRequest,
)
from ragson_server.infrastructure.app_database.schemas import QueryType

ROOT_FOLDER_LABEL = "(root)"

QUERY_TYPE_GUIDE: dict[QueryType, str] = {
    QueryType.SINGLE_HOP_FACT: (
        "one fact from one concept. Baseline that every architecture should pass."
    ),
    QueryType.EXACT_TERM: (
        "asks with an exact code, ID, name or number from the text. Separates BM25 and hybrid "
        "retrieval from dense-only retrieval."
    ),
    QueryType.PARAPHRASE: (
        "the same kind of fact asked with different vocabulary than the source. Separates dense "
        "retrieval and query expansion from BM25."
    ),
    QueryType.MULTI_HOP: (
        "needs two linked concepts. Separates knowledge-graph, Just grep and query "
        "decomposition from single-shot retrieval."
    ),
    QueryType.COMPARATIVE: (
        "compares or combines two concepts in the same folder. Separates query decomposition "
        "and reranking."
    ),
    QueryType.ABSTRACT: (
        "a summary-level question answered by a whole concept. Separates chunk sizes and "
        "parent-document retrieval."
    ),
    QueryType.TRUST_TRAP: (
        "a deprecated, stale or unverified concept conflicts with a current one; the expected "
        "answer follows the current one. Separates concept filters and trust-aware reranking."
    ),
    QueryType.UNANSWERABLE: (
        "a near-miss topic the knowledge base does not cover. Tests that the answer refuses "
        "instead of guessing."
    ),
}

TEST_PLAN_INSTRUCTION = """You design an evaluation testset that tells retrieval-augmented \
generation (RAG) architectures apart, for the knowledge base profiled in the user message.
Plan the number of test cases that the user message gives. Use only the query types that the \
user message allows. Each query type means:
{query_types}

Rules:
- Weight the types by what this knowledge base can support and what separates architectures \
best. Quotas must add up to the number of test cases in the user message.
- Keep at least 10% unanswerable cases.
- Use the tools to look at concepts before you decide: list_concepts, read_concept and \
linked_concepts. Name concepts worth focusing on in focus_concept_paths.
- For every quota, the rationale says in one or two sentences which architectures it separates \
here.
- The summary says in at most three sentences what the testset covers."""

CASE_WRITING_INSTRUCTION = """You write test cases for a retrieval-augmented generation (RAG) \
evaluation testset. Write exactly one case per seed in the user message, in the same order, \
with the query type the seed asks for.

Rules:
- Questions are standalone. Never say "according to the document", "the passage" or \
"the context".
- Ask as one of the personas that the user message lists, and spread the cases across them.
- Write in one of the styles that the user message lists, and spread the cases across them. \
Vary the length.
- paraphrase questions avoid the key terms of the source; exact_term questions include them \
verbatim.
- Answers are short and atomic: at most two sentences.
- Every case that is not unanswerable lists its expected_source_paths and gives at least one \
evidence quote per path, copied verbatim from that concept's text (12 to 400 characters).
- multi_hop and comparative cases cite both seed concepts. trust_trap cases follow the current \
concept and cite it.
- unanswerable cases ask about something close to the seed topics that the knowledge base does \
not cover. Their expected_source_paths and evidence are empty and their expected_answer is: \
"{unanswerable_answer}".
- Write in the language of the knowledge base content."""


def _query_type_lines() -> str:
    return "\n".join(
        f"- {query_type.value}: {guide}" for query_type, guide in QUERY_TYPE_GUIDE.items()
    )


def _allowed_query_types(query_types: frozenset[QueryType]) -> str:
    return ", ".join(
        query_type.value for query_type in QUERY_TYPE_GUIDE if query_type in query_types
    )


def _rendered_counts(counts: dict[str, int]) -> str:
    return ", ".join(f"{label} {count}" for label, count in sorted(counts.items())) or "none"


def _rendered_profile(profile: KnowledgeBaseProfile) -> str:
    folders = "\n".join(
        f"- {folder.path or ROOT_FOLDER_LABEL}: {folder.concept_count} concepts, "
        f"for example {'; '.join(folder.sample_titles)}"
        for folder in profile.folders
    )
    return (
        f"Knowledge base: {profile.knowledge_base_id}\n"
        f"Concepts: {profile.concept_count}\n"
        f"Concept types: {_rendered_counts(profile.concept_types)}\n"
        f"Statuses: {_rendered_counts(profile.statuses)}\n"
        f"Trust tiers: {_rendered_counts(profile.trust_tiers)}\n"
        f"Stale concepts: {profile.stale_concepts}\n"
        f"Links between concepts: {profile.link_count}\n"
        f"Concepts that can anchor a trust trap: {profile.trust_trap_candidates}\n"
        f"Top tags: {', '.join(profile.top_tags) or 'none'}\n"
        f"Folders:\n{folders}"
    )


def _rendered_seed(position: int, seed: SeedSet, concept_characters: int) -> str:
    heading = f"Seed {position}: {seed.query_type.value}"
    if seed.query_type is QueryType.UNANSWERABLE:
        return f"{heading}\nTopics nearby: {'; '.join(seed.near_topics)}"
    concepts = "\n\n".join(
        f"[{concept.path}] {concept.title} (status {concept.status}, "
        f"trust {concept.trust_tier})\n{concept.body[:concept_characters]}"
        for concept in seed.concepts
    )
    return f"{heading}\n{concepts}"


class TestPlanPrompt(Prompt):
    __test__ = False

    name = PromptName.TESTSET_TEST_PLAN
    shows_date = True

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return TEST_PLAN_INSTRUCTION.format(query_types=_query_type_lines())

    @override
    def _data(self, request: FrozenModel) -> str:
        plan_request = TestPlanPromptRequest.model_validate(request)
        return (
            f"{_rendered_profile(plan_request.profile)}\n\n"
            f"Allowed query types: {_allowed_query_types(plan_request.query_types)}\n"
            f"Test cases to plan: {plan_request.case_count}"
        )


class CaseWritingPrompt(Prompt):
    name = PromptName.TESTSET_CASE_WRITING
    shows_date = True

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return CASE_WRITING_INSTRUCTION.format(unanswerable_answer=UNANSWERABLE_EXPECTED_ANSWER)

    @override
    def _data(self, request: FrozenModel) -> str:
        writing_request = CaseWritingPromptRequest.model_validate(request)
        seeds = "\n\n".join(
            _rendered_seed(position, seed, writing_request.concept_characters)
            for position, seed in enumerate(writing_request.seed_sets, start=1)
        )
        return (
            f"{seeds}\n\n"
            f"Personas: {', '.join(writing_request.personas)}\n"
            f"Styles: {', '.join(writing_request.styles)}"
        )
