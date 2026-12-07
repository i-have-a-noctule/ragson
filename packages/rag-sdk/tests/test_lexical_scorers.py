from rag_sdk.integrations.rank_bm25.scorers import BM25OkapiScorer, BM25PlusScorer
from rag_sdk.lexical.schemas import BM25Config

CORPUS = [
    ["vacation", "policy", "carry", "over"],
    ["vacation", "calendar"],
    ["vacation", "benefits", "overview"],
]
TERM_IN_EVERY_DOCUMENT = ["vacation"]


def test_bm25_plus_scores_a_term_found_in_every_document():
    plus_scores = BM25PlusScorer(config=BM25Config()).index(CORPUS).scores(TERM_IN_EVERY_DOCUMENT)

    assert all(score > 0 for score in plus_scores)


def test_bm25_okapi_and_bm25_plus_agree_on_a_rare_term():
    okapi = BM25OkapiScorer(config=BM25Config()).index(CORPUS).scores(["calendar"])
    plus = BM25PlusScorer(config=BM25Config()).index(CORPUS).scores(["calendar"])

    assert max(range(len(CORPUS)), key=okapi.__getitem__) == 1
    assert max(range(len(CORPUS)), key=plus.__getitem__) == 1
