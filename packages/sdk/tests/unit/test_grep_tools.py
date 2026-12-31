"""The grep, glob and read_file tools of an agent, on the files of a knowledge base.

Catches:
- a pattern that never ends, or that fills the memory, and holds the whole experiment
- an empty glob from the model that hides every file
- a file that hides behind the same path in another knowledge base
- a tool that shows a file outside the filter of the question
- a cut result that looks complete, so the agent stops too soon
- a match hidden in the middle of a long line
- a list of paths that counts as evidence the agent never read
- a glob that searches the wrong files, or takes minutes on a deep folder
- a file that the agent can not read to its end
"""

from collections.abc import Callable
from pathlib import Path

import pytest

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.glob import GlobTool
from ragson_sdk.strategies.agent_tools.grep import TOO_SLOW, GrepTool
from ragson_sdk.strategies.agent_tools.knowledge_files import KnowledgeFiles, matches_glob
from ragson_sdk.strategies.agent_tools.read_file import ReadFileTool

type WriteFiles = Callable[[dict[str, str]], KnowledgeFiles]

EVERY_FILE = AgentToolContext(knowledge_base_ids=("shop",))
POLICIES_ONLY = EVERY_FILE.model_copy(
    update={"concept_filter": ConceptFilter(root_folders=("policies",))}
)
SHORTEST_RESULT = EVERY_FILE.model_copy(update={"max_result_characters": 40})


def document(body: str) -> str:
    """The agent sees seven lines of front matter, so the body starts at line 8."""
    return f"---\ntype: note\ntitle: Note\n---\n{body}"


@pytest.fixture
def write_files(tmp_path: Path) -> WriteFiles:
    def write(bodies: dict[str, str]) -> KnowledgeFiles:
        for path, body in bodies.items():
            file = tmp_path / "shop" / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(document(body), encoding="utf-8")
        return KnowledgeFiles(
            concept_lookup=ConceptLookup(
                loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path
            )
        )

    return write


async def test_grep_shows_each_matching_line_with_its_number_in_path_order(write_files: WriteFiles):
    files = write_files({"b.md": "refund late", "a.md": "first\nRefund\nrefund now"})

    output = await GrepTool(files=files).run({"pattern": "refund"}, EVERY_FILE)

    assert output.text == "a.md:10:refund now\nb.md:8:refund late"
    assert [chunk.text for chunk in output.touched_chunks] == ["refund now", "refund late"]


async def test_grep_separates_the_groups_of_lines_around_its_matches(write_files: WriteFiles):
    files = write_files({"a.md": "one\nrefund\ntwo\nthree\nfour\nrefund"})

    output = await GrepTool(files=files).run({"pattern": "refund", "context_lines": 1}, EVERY_FILE)

    assert output.text == (
        "a.md-8-one\na.md:9:refund\na.md-10-two\n--\na.md-12-four\na.md:13:refund"
    )


async def test_a_pattern_that_backtracks_for_ever_stops(write_files: WriteFiles):
    files = write_files({"a.md": "a" * 5000 + "b"})

    output = await GrepTool(files=files).run({"pattern": "(a+)+$"}, EVERY_FILE)

    assert output.text == TOO_SLOW


async def test_an_invalid_pattern_names_its_mistake(write_files: WriteFiles):
    files = write_files({"a.md": "refund"})

    output = await GrepTool(files=files).run({"pattern": "(refund"}, EVERY_FILE)

    assert output.text.startswith("invalid pattern: missing )")


async def test_grep_shows_the_text_around_a_match_deep_in_a_long_line(write_files: WriteFiles):
    files = write_files({"a.md": f"{'x' * 3000}refund{'y' * 3000}"})

    output = await GrepTool(files=files).run({"pattern": "refund"}, EVERY_FILE)

    assert output.text == f"a.md:8:…{'x' * 150}refund{'y' * 344}…"


async def test_a_cut_grep_result_says_how_much_is_missing(write_files: WriteFiles):
    files = write_files({"a.md": "refund one\nrefund two\nrefund three"})

    output = await GrepTool(files=files).run({"pattern": "refund"}, SHORTEST_RESULT)

    assert output.text == (
        "a.md:8:refund one\na.md:9:refund two\n"
        "(cut: 2 of 3 matching lines, from 1 of 1 files. Use a narrower pattern, a glob, "
        "or output files)"
    )
    assert [chunk.text for chunk in output.touched_chunks] == ["refund one\nrefund two"]


async def test_a_list_of_matching_files_is_not_evidence(write_files: WriteFiles):
    files = write_files({"a.md": "refund\nrefund", "b.md": "shipping"})

    output = await GrepTool(files=files).run({"pattern": "refund", "output": "files"}, EVERY_FILE)

    assert output.text == "a.md:2"
    assert output.touched_chunks == ()


async def test_no_tool_shows_a_file_outside_the_filter_of_the_question(write_files: WriteFiles):
    files = write_files({"policies/a.md": "refund", "drafts/b.md": "refund"})

    grep = await GrepTool(files=files).run({"pattern": "refund"}, POLICIES_ONLY)
    listing = await GlobTool(files=files).run({}, POLICIES_ONLY)
    hidden_file = await ReadFileTool(files=files).run({"path": "drafts/b.md"}, POLICIES_ONLY)

    assert grep.text == "policies/a.md:8:refund"
    assert listing.text == "policies/a.md"
    assert hidden_file.text == "no such file: drafts/b.md"
    assert hidden_file.touched_chunks == ()


async def test_a_cut_list_of_files_says_how_many_are_missing(write_files: WriteFiles):
    files = write_files({f"policy-number-{number}.md": "text" for number in range(4)})

    output = await GlobTool(files=files).run({}, SHORTEST_RESULT)

    assert output.text == (
        "policy-number-0.md\npolicy-number-1.md\n(cut: 2 of 4 files. Use a narrower pattern)"
    )


async def test_read_file_continues_at_the_offset_it_gives(write_files: WriteFiles):
    files = write_files({"a.md": "one\ntwo\nthree"})
    read_file = ReadFileTool(files=files)

    first = await read_file.run({"path": "a.md", "offset": 8, "limit": 2}, EVERY_FILE)
    second = await read_file.run({"path": "a.md", "offset": 10}, EVERY_FILE)

    assert first.text == "8\tone\n9\ttwo\n(lines 8-9 of 10. Continue with offset 10)"
    assert second.text == "10\tthree"
    assert [chunk.text for chunk in second.touched_chunks] == ["three"]


@pytest.mark.parametrize(
    ("path", "pattern", "is_match"),
    [
        ("policies/refunds.md", "*refund*", True),
        ("policies/refunds.md", "**", True),
        ("policies/refunds.md", "policies/**", True),
        ("policies/2024/refunds.md", "policies/*.md", False),
        ("policies/2024/refunds.md", "policies/**/*.md", True),
        ("policies/refunds.md", "policies/**/*.md", True),
        ("old/policies/refunds.md", "policies/**", False),
        ("policies/refunds.md", "policies", False),
        ("a/" * 60 + "refunds.md", "**/a/" * 30 + "b", False),
    ],
)
def test_a_glob_selects_files_as_ripgrep_does(path: str, pattern: str, *, is_match: bool):
    assert matches_glob(path, pattern) is is_match


@pytest.mark.parametrize(
    ("pattern", "message"),
    [
        ("(?R)", "invalid pattern: a pattern cannot call itself"),
        ("(?P<word>a(?&word))", "invalid pattern: a pattern cannot call itself"),
        ("(?P<word>a(?P&word))", "invalid pattern: a pattern cannot call itself"),
        ("(?x)(?R )", "invalid pattern: a pattern cannot call itself"),
        ("(?x)(a?(?-\x1c1))", "invalid pattern: a pattern cannot call itself"),
        ("(?x)(?+\x1c1)(a)", "invalid pattern: a pattern cannot call itself"),
        ("(?x)(?P<word>a(?P >word))", "invalid pattern: a pattern cannot call itself"),
        (r"\\(?R)", "invalid pattern: a pattern cannot call itself"),
        ("(?:x){e<=99999999999}", "invalid pattern: "),
    ],
)
async def test_a_pattern_that_breaks_the_search_gets_a_message(
    write_files: WriteFiles, pattern: str, message: str
):
    files = write_files({"a.md": "refund"})

    output = await GrepTool(files=files).run({"pattern": pattern}, EVERY_FILE)

    assert output.text.startswith(message)


@pytest.mark.parametrize("glob", ["", "./policies/a.md"])
async def test_an_empty_glob_and_the_current_folder_hide_no_file(
    write_files: WriteFiles, glob: str
):
    files = write_files({"policies/a.md": "refund"})

    output = await GrepTool(files=files).run({"pattern": "refund", "glob": glob}, EVERY_FILE)

    assert output.text == "policies/a.md:8:refund"


async def test_read_file_shows_the_same_path_of_each_knowledge_base(
    write_files: WriteFiles, tmp_path: Path
):
    files = write_files({"a.md": "refund in five days"})
    (tmp_path / "office").mkdir()
    (tmp_path / "office" / "a.md").write_text(document("refund in nine days"), encoding="utf-8")
    both = EVERY_FILE.model_copy(update={"knowledge_base_ids": ("shop", "office")})

    output = await ReadFileTool(files=files).run({"path": "a.md", "offset": 8}, both)

    assert output.text == (
        "knowledge base shop:\n8\trefund in five days\n\n"
        "knowledge base office:\n8\trefund in nine days"
    )


async def test_grep_finds_the_text_of_a_call_that_is_escaped(write_files: WriteFiles):
    files = write_files({"a.md": "the call (?R)"})

    output = await GrepTool(files=files).run({"pattern": r"\(\?R\)"}, EVERY_FILE)

    assert output.text == "a.md:8:the call (?R)"
