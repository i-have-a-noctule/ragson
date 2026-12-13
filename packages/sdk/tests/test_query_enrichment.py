from typing import override

import pytest

from ragson_sdk.prompts.schemas import PromptName
from ragson_sdk.query_enrichment.base import QueryEnricher
from ragson_sdk.query_enrichment.enrichers.decomposition import DecompositionEnricher
from ragson_sdk.query_enrichment.enrichers.expansion import ExpansionEnricher
from ragson_sdk.query_enrichment.enrichers.hypothetical_answer import HypotheticalAnswerEnricher
from ragson_sdk.query_enrichment.enrichers.rewriting import RewritingEnricher
from ragson_sdk.query_enrichment.errors import EnrichmentOutputError
from ragson_sdk.query_enrichment.schemas import (
    DecompositionSettings,
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
    ExpansionSettings,
    HypotheticalAnswerSettings,
    QueryEnrichmentConfig,
    QueryPlan,
    RewritingSettings,
    RoutingSettings,
)
from ragson_sdk.query_enrichment.search_queries import distinct_search_queries
from ragson_sdk.testing.language_models import FAKE_USAGE, ScriptedLanguageModel

QUESTION = "Can I get anything back if I stop my plan early?"


def request_for(*search_queries: str) -> EnrichmentRequest:
    return EnrichmentRequest(
        plan=QueryPlan(question=QUESTION, search_queries=search_queries or (QUESTION,))
    )


class QuestionChangingEnricher(QueryEnricher):
    name = EnrichmentTechnique.REWRITING

    @property
    @override
    def model_name(self) -> str:
        return "none"

    @override
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        return EnrichmentResult(plan=QueryPlan(question="other", search_queries=("other",)))


class IncompleteEnricher(QueryEnricher):
    name = EnrichmentTechnique.REWRITING

    @property
    @override
    def model_name(self) -> str:
        return "none"


def test_an_enricher_without_its_hook_cannot_be_built():
    with pytest.raises(TypeError):
        IncompleteEnricher()  # pyright: ignore[reportAbstractUsage]


async def test_an_enricher_never_changes_the_original_question():
    with pytest.raises(EnrichmentOutputError):
        await QuestionChangingEnricher().enrich(request_for())


async def test_rewriting_replaces_the_primary_query():
    language_model = ScriptedLanguageModel(['["Refund eligibility for early cancellation"]'])
    enricher = RewritingEnricher(language_model=language_model, settings=RewritingSettings())

    result = await enricher.enrich(request_for())

    assert result.plan.question == QUESTION
    assert result.plan.search_queries == ("Refund eligibility for early cancellation",)
    assert result.usage == FAKE_USAGE
    assert language_model.requests[0].prompt_name == PromptName.ENRICH_REWRITE


async def test_rewriting_can_keep_the_original_query():
    enricher = RewritingEnricher(
        language_model=ScriptedLanguageModel(['["Refund eligibility"]']),
        settings=RewritingSettings(keep_original_query=True),
    )

    assert (await enricher.enrich(request_for())).plan.search_queries == (
        "Refund eligibility",
        QUESTION,
    )


async def test_decomposition_writes_at_most_the_allowed_sub_questions():
    language_model = ScriptedLanguageModel(['["one", "two", "three"]'])
    enricher = DecompositionEnricher(
        language_model=language_model, settings=DecompositionSettings(maximum_sub_questions=2)
    )

    result = await enricher.enrich(request_for())

    assert result.plan.search_queries == ("one", "two")
    assert language_model.requests[0].prompt_name == PromptName.ENRICH_DECOMPOSE


async def test_expansion_adds_the_terms_of_each_query_in_one_call():
    language_model = ScriptedLanguageModel(
        [
            '[{"query_number": 1, "terms": ["maternity leave", "family leave", "extra"]},'
            ' {"query_number": 2, "terms": ["overtime"]}]'
        ]
    )
    enricher = ExpansionEnricher(
        language_model=language_model, settings=ExpansionSettings(maximum_terms=2)
    )

    result = await enricher.enrich(request_for("parental leave", "pay rules"))

    assert result.plan.search_queries == (
        "parental leave maternity leave family leave",
        "pay rules overtime",
    )
    assert len(language_model.requests) == 1


async def test_expansion_without_terms_fails_the_run():
    enricher = ExpansionEnricher(
        language_model=ScriptedLanguageModel(['[{"query_number": 3, "terms": ["x"]}]']),
        settings=ExpansionSettings(),
    )

    with pytest.raises(EnrichmentOutputError):
        await enricher.enrich(request_for("parental leave"))


async def test_the_hypothetical_answer_joins_each_query():
    language_model = ScriptedLanguageModel(['["Up to five unused days carry over."]'])
    enricher = HypotheticalAnswerEnricher(
        language_model=language_model, settings=HypotheticalAnswerSettings()
    )

    result = await enricher.enrich(request_for())

    assert result.plan.search_queries == ("Up to five unused days carry over.", QUESTION)
    assert language_model.requests[0].prompt_name == PromptName.ENRICH_HYPOTHETICAL_ANSWER


async def test_the_hypothetical_answer_can_replace_the_query():
    enricher = HypotheticalAnswerEnricher(
        language_model=ScriptedLanguageModel(['["An answer."]']),
        settings=HypotheticalAnswerSettings(keep_original_query=False),
    )

    assert (await enricher.enrich(request_for())).plan.search_queries == ("An answer.",)


@pytest.mark.parametrize("model_output", ["not json", "[]", '["   "]'])
async def test_a_bad_model_output_fails_the_run(model_output: str):
    enricher = RewritingEnricher(
        language_model=ScriptedLanguageModel([model_output]), settings=RewritingSettings()
    )

    with pytest.raises(EnrichmentOutputError):
        await enricher.enrich(request_for())


def test_repeated_queries_are_searched_once():
    assert distinct_search_queries(["Leave", " leave ", "", "Pay"]) == ("Leave", "Pay")


def test_the_config_lists_its_techniques_in_the_fixed_order():
    config = QueryEnrichmentConfig(expansion=ExpansionSettings(), routing=RoutingSettings())

    assert config.techniques == (EnrichmentTechnique.ROUTING, EnrichmentTechnique.EXPANSION)
    assert config.uses_language_model
    assert not QueryEnrichmentConfig(routing=RoutingSettings()).uses_language_model
