from rag_sdk.lexical.schemas import TextLanguage
from rag_sdk.lexical.tokenization import tokenize


def test_tokenize_lowercases_and_drops_english_stopwords():
    assert tokenize("What is the Premium SLA for a P1 incident?") == [
        "premium",
        "sla",
        "p1",
        "incident",
    ]


def test_tokenize_drops_the_stopwords_of_the_knowledge_base_language():
    question = "Cuántos días de la licencia se acumulan"

    assert tokenize(question, TextLanguage.SPANISH) == ["cuántos", "días", "licencia", "acumulan"]
    assert "de" in tokenize(question, TextLanguage.ENGLISH)
    assert tokenize("the and of", TextLanguage.NONE) == ["the", "and", "of"]
