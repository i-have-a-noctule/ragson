from rag_sdk.prompts.schemas import PromptName
from rag_sdk.query_transformation.factory import build_query_transformer
from rag_sdk.query_transformation.schemas import QueryTransformerName, TransformRequest
from rag_sdk.testing.language_models import FAKE_USAGE, ScriptedLanguageModel

REQUEST = TransformRequest(query="How many vacation days carry over?", variant_count=4)


def test_the_hypothetical_answer_is_the_only_query():
    language_model = ScriptedLanguageModel(["  Up to five unused days carry over.  "])
    transformer = build_query_transformer(
        QueryTransformerName.HYPOTHETICAL_ANSWER, language_model=language_model
    )

    variants = transformer.transform(REQUEST)

    assert variants.queries == ("Up to five unused days carry over.",)
    assert variants.usage == FAKE_USAGE
    assert language_model.requests[0].prompt_name == PromptName.QUERY_HYPOTHETICAL_ANSWER


def test_an_empty_hypothetical_answer_writes_no_query():
    transformer = build_query_transformer(
        QueryTransformerName.HYPOTHETICAL_ANSWER,
        language_model=ScriptedLanguageModel(["   "]),
    )

    assert transformer.transform(REQUEST).queries == ()


def test_question_variants_parse_the_model_list():
    transformer = build_query_transformer(
        QueryTransformerName.MULTI_QUERY,
        language_model=ScriptedLanguageModel(['["carry over days", "unused leave"]']),
    )

    assert transformer.transform(REQUEST).queries == ("carry over days", "unused leave")
