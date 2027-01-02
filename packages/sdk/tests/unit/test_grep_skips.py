"""Grep skips a file whose whole text has no match, before it reads the lines.

Catches:
- a file with a matching line that the skip drops, so the agent answers without its evidence
- a slow pattern that passes the time limit of the search, because it skips every file
"""

import pytest
import regex
from hypothesis import assume, example, given, settings
from hypothesis import strategies as st

from ragson_sdk.knowledge.okf_loader import parse_concept
from ragson_sdk.strategies.agent_tools.grep import matching_files
from ragson_sdk.strategies.agent_tools.knowledge_files import KnowledgeFile

PATTERNS = st.lists(
    st.sampled_from(
        [
            r"a",
            r"b",
            r"A",
            r"5",
            r".",
            r"\b",
            r"\d",
            r"\w",
            r"\s",
            r"\W",
            r"\.",
            r"|",
            r"(a|b)",
            r"(?:b)",
            r"?",
            r"*",
            r"+",
            r"{2}",
            r"{1,}",
            r"++",
            r"*+",
            r"^",
            r"$",
            r"[^a]",
            r"[ab]",
            r"(?=b)",
            r"(?<!a)",
            r"\A",
            r"\Z",
            r"(?i)",
            r"(?s)",
            r"(?>a+)",
        ]
    ),
    min_size=1,
    max_size=6,
).map("".join)


def compiles(pattern: str) -> bool:
    try:
        regex.compile(pattern)
    except regex.error:
        return False
    return True


def lines_with_a_match(pattern: str, lines: tuple[str, ...]) -> dict[int, int]:
    matches = {number: regex.search(pattern, line) for number, line in enumerate(lines, start=1)}
    return {number: match.start() for number, match in matches.items() if match is not None}


def note(body: str) -> KnowledgeFile:
    return KnowledgeFile(
        knowledge_base_id="shop", document=parse_concept(body.encode(), "note.md"), front_matter=()
    )


@settings(max_examples=1500)
@given(pattern=PATTERNS, body=st.text("aAb5 .\n\r\x0c\u2028", max_size=30))
@example(pattern="^b", body="a\nb")
@example(pattern="a$", body="a\nb")
@example(pattern=r"[^a]++a", body="b\nba")
def test_the_skip_loses_no_matching_line(pattern: str, body: str):
    assume(compiles(pattern))
    file = note(body)

    found = matching_files([file], regex.compile(pattern))

    assert [dict(matches.match_starts) for matches in found] == list(
        filter(None, [lines_with_a_match(pattern, file.lines)])
    )


def test_the_time_limit_covers_the_files_that_are_skipped():
    with pytest.raises(TimeoutError):
        matching_files([note("a refund")], regex.compile("shipping"), maximum_seconds=0)
