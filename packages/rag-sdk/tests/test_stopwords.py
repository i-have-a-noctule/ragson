from rag_sdk.retrieval.lexical_index import tokenize


def test_tokenize_lowercases_and_drops_english_stopwords():
    assert tokenize("What is the Premium SLA for a P1 incident?") == [
        "premium",
        "sla",
        "p1",
        "incident",
    ]
