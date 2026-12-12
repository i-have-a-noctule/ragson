import pytest

from ragson_sdk.evaluation.text_analysis import (
    content_tokens,
    detect_language,
    extract_cited_paths,
    extract_figures,
    extract_proper_names,
    is_refusal,
    normalize_number,
    word_tokens,
)

CURLY_APOSTROPHE = "\u2019"


@pytest.mark.parametrize(
    ("raw_number", "normalized"),
    [("1,140", "1140"), ("1.140", "1140"), ("12,000", "12000"), ("99.5", "99.5"), ("99,5", "99.5")],
)
def test_normalize_number_unifies_thousands_and_decimal_separators(raw_number, normalized):
    assert normalize_number(raw_number) == normalized


def test_extract_figures_finds_numbers_times_identifiers_and_code():
    answer = (
        "Production runs in eu-south-1 on firmware 4.2.1; core hours are 10:00 to 16:00, "
        "the plan costs €1,140 and you should run `nctl gateway status` [operations/runbook.md]."
    )

    assert extract_figures(answer) == {
        "eu-south-1",
        "4.2.1",
        "10:00",
        "16:00",
        "1140",
        "nctl gateway status",
    }


def test_extract_figures_ignores_citations_and_list_markers():
    answer = "1. Release 2026.02.10 [operations/postmortem-2026-02-14.md]\n2. Next step"

    assert extract_figures(answer) == {"2026.02.10"}


def test_extract_cited_paths_keeps_first_occurrence_order():
    answer = "A [policies/a.md] and B [policies/b.md], again [policies/a.md]."

    assert extract_cited_paths(answer) == ["policies/a.md", "policies/b.md"]


def test_extract_proper_names_skips_sentence_starts():
    answer = "Burrow replaced the VPN. It is run by the Edge Platform team."

    assert extract_proper_names(answer) == {"Edge Platform"}


@pytest.mark.parametrize(
    ("answer", "expected"),
    [
        ("The passages are insufficient to answer this question.", True),
        ("Los pasajes no contienen información sobre el perro del CFO.", True),
        (f"The provided passages don{CURLY_APOSTROPHE}t specify the vacation days.", True),
        (f"The passages name the CFO but don{CURLY_APOSTROPHE}t say his dog's name.", True),
        (f"I couldn{CURLY_APOSTROPHE}t find the dog's name in the available information.", True),
        ("Los pasajes no especifican cuántos días de vacaciones tiene.", True),
        ("Full-time employees get 26 vacation days.", False),
    ],
)
def test_is_refusal_detects_english_and_spanish_refusals(answer, expected):
    assert is_refusal(answer) is expected


def test_detect_language_and_content_tokens_drop_both_stopword_sets():
    assert detect_language("The employee has the right to take the days off") == "en"
    assert detect_language("El empleado tiene los días de vacaciones y los festivos") == "es"
    assert detect_language("26 days") is None
    assert content_tokens("Los días de vacaciones for the team") == ["días", "vacaciones", "team"]


def test_word_tokens_lowercase_and_keep_stopwords():
    assert word_tokens("The API, v2!") == ["the", "api", "v2"]
