from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from itertools import groupby
from time import perf_counter
from typing import ClassVar, Literal, override

import regex
from pydantic import Field, JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import (
    AgentTool,
    AgentToolContext,
    AgentToolOutput,
    failed_output,
)
from ragson_sdk.strategies.agent_tools.knowledge_files import (
    MAXIMUM_GLOB_CHARACTERS,
    KnowledgeFile,
    KnowledgeFiles,
    matches_glob,
    passages_read,
)
from ragson_sdk.strategies.agent_tools.results import count_that_fit

GREP_TOOL_NAME: AgentToolName = "grep"
MAXIMUM_PATTERN_CHARACTERS = 500
MAXIMUM_CONTEXT_LINES = 10
# A paragraph of a parsed PDF is one line, so a long line shows only the text around its match.
MAXIMUM_LINE_CHARACTERS = 500
CHARACTERS_BEFORE_MATCH = 150
CUT_MARK = "…"
GROUP_SEPARATOR = "--"
# The model writes the pattern, and a bad one can backtrack for ever on one line.
MAXIMUM_LINE_SECONDS = 1.0
# A good pattern reads a large knowledge base in seconds, also beside other searches.
MAXIMUM_SEARCH_SECONDS = 30.0
# A pattern that calls itself can fill the memory before any time limit stops it.
# `(?P` calls a group unless it names one (<) or repeats its text (=), and `(?-` calls one
# unless a letter follows, which turns a flag off. It reads the start of
# the call only, so no space, comment or missing end can hide one.
ESCAPED_CHARACTER = regex.compile(r"\\.", regex.DOTALL)
PATTERN_CALL = regex.compile(r"\(\?(?:R|\d|\+|-[^A-Za-z]|&|P[^<=])")
# A pattern of these parts that matches a line also matches the whole text at that place, so a
# file with no match in its text has none in its lines. It leaves out what a neighbour line can
# change: an anchor, a lookaround, an atomic part (`a++`) and a flag.
SAME_MATCH_IN_THE_TEXT = regex.compile(
    r"(?:[\w ,:;/'\"%@&=<>!~_-]|\\[bdw.]"
    r"|\.|\||\((?!\?)|\(\?:|\)|(?:[*+?]|\{\d+(?:,\d*)?\})(?![+]))+"
)
RECURSION_REFUSED = "invalid pattern: a pattern cannot call itself"
NO_MATCHES = "no matches"
TOO_SLOW = "the pattern takes too long to match: use a simpler pattern or a narrower glob"


class GrepArguments(FrozenModel):
    pattern: str = Field(min_length=1, max_length=MAXIMUM_PATTERN_CHARACTERS)
    glob: str | None = Field(default=None, max_length=MAXIMUM_GLOB_CHARACTERS)
    ignore_case: bool = False
    context_lines: int = Field(default=0, ge=0, le=MAXIMUM_CONTEXT_LINES)
    output: Literal["lines", "files"] = "lines"


@dataclass(frozen=True, slots=True)
class FileMatches:
    file: KnowledgeFile
    # Where the first match of each matching line starts, by line number.
    match_starts: Mapping[int, int]


@dataclass(frozen=True, slots=True)
class _ShownLine:
    file: KnowledgeFile
    text: str
    output: str
    is_match: bool


def matching_files(
    files: Sequence[KnowledgeFile],
    pattern: regex.Pattern[str],
    *,
    maximum_seconds: float = MAXIMUM_SEARCH_SECONDS,
) -> tuple[FileMatches, ...]:
    """Raises TimeoutError when one line or the whole search takes more than its limit."""
    deadline = perf_counter() + maximum_seconds
    found: list[FileMatches] = []
    can_skip = SAME_MATCH_IN_THE_TEXT.fullmatch(pattern.pattern) is not None
    for file in files:
        if perf_counter() > deadline:
            raise TimeoutError
        if can_skip:
            try:
                if not pattern.search(file.text, timeout=MAXIMUM_LINE_SECONDS, concurrent=True):
                    continue
            except TimeoutError:
                # The limit is for one line, so only the lines can tell, here and in the next files.
                can_skip = False
        match_starts: dict[int, int] = {}
        for line_number, line in enumerate(file.lines, start=1):
            if perf_counter() > deadline:
                raise TimeoutError
            match = pattern.search(line, timeout=MAXIMUM_LINE_SECONDS, concurrent=True)
            if match is not None:
                match_starts[line_number] = match.start()
        if match_starts:
            found.append(FileMatches(file=file, match_starts=match_starts))
    return tuple(found)


def _clipped(line: str, match_start: int) -> str:
    if len(line) <= MAXIMUM_LINE_CHARACTERS:
        return line
    start = max(0, match_start - CHARACTERS_BEFORE_MATCH)
    end = start + MAXIMUM_LINE_CHARACTERS
    return f"{CUT_MARK if start else ''}{line[start:end]}{CUT_MARK if end < len(line) else ''}"


def _shown_lines(matches: FileMatches, context_lines: int) -> list[_ShownLine]:
    """The lines as grep prints them: `path:12:match`, `path-13-context`, `--` between groups."""
    file = matches.file
    line_numbers = sorted(
        {
            near
            for line_number in matches.match_starts
            for near in range(line_number - context_lines, line_number + context_lines + 1)
            if 1 <= near <= len(file.lines)
        }
    )
    shown: list[_ShownLine] = []
    previous: int | None = None
    for line_number in line_numbers:
        is_match = line_number in matches.match_starts
        text = _clipped(file.lines[line_number - 1], matches.match_starts.get(line_number, 0))
        mark = ":" if is_match else "-"
        starts_group = context_lines > 0 and previous is not None and line_number > previous + 1
        separator = f"{GROUP_SEPARATOR}\n" if starts_group else ""
        shown.append(
            _ShownLine(
                file=file,
                text=text,
                output=f"{separator}{file.path}{mark}{line_number}{mark}{text}",
                is_match=is_match,
            )
        )
        previous = line_number
    return shown


def _lines_output(
    found: Sequence[FileMatches], context_lines: int, max_characters: int
) -> AgentToolOutput:
    lines = [line for matches in found for line in _shown_lines(matches, context_lines)]
    shown = lines[: count_that_fit([line.output for line in lines], max_characters)]
    texts_by_file = [
        (file, "\n".join(line.text for line in lines_of_file))
        for file, lines_of_file in groupby(shown, key=lambda line: line.file)
    ]
    touched = tuple(
        chunk
        for file, text in texts_by_file
        for chunk in passages_read(file, text, found_by=GREP_TOOL_NAME)
    )
    output = "\n".join(line.output for line in shown)
    if len(shown) < len(lines):
        match_count = sum(len(matches.match_starts) for matches in found)
        shown_match_count = sum(line.is_match for line in shown)
        output += (
            f"\n(cut: {shown_match_count} of {match_count} matching lines, from "
            f"{len(texts_by_file)} of {len(found)} files. "
            "Use a narrower pattern, a glob, or output files)"
        )
    return AgentToolOutput(text=output, touched_chunks=touched)


def _files_output(found: Sequence[FileMatches], max_characters: int) -> AgentToolOutput:
    """Paths and counts only: the agent read no text yet, so nothing counts as evidence."""
    outputs = [f"{matches.file.path}:{len(matches.match_starts)}" for matches in found]
    shown_count = count_that_fit(outputs, max_characters)
    text = "\n".join(outputs[:shown_count])
    if shown_count < len(outputs):
        text += f"\n(cut: {shown_count} of {len(outputs)} files)"
    return AgentToolOutput(text=text)


def _search_output(
    files: Sequence[KnowledgeFile],
    pattern: regex.Pattern[str],
    grep: GrepArguments,
    max_characters: int,
) -> AgentToolOutput:
    try:
        found = matching_files(files, pattern)
    except TimeoutError:
        return failed_output(TOO_SLOW)
    if not found:
        return AgentToolOutput(text=NO_MATCHES)
    if grep.output == "files":
        return _files_output(found, max_characters)
    return _lines_output(found, grep.context_lines, max_characters)


def _calls_itself(pattern: str) -> bool:
    """An escaped parenthesis opens no group, so the escapes leave first."""
    return PATTERN_CALL.search(ESCAPED_CHARACTER.sub("_", pattern)) is not None


class GrepTool(AgentTool):
    name: ClassVar[AgentToolName] = GREP_TOOL_NAME

    def __init__(self, *, files: KnowledgeFiles) -> None:
        self._files = files

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=(
                "Search the text of the files with a regular expression, line by line, like "
                "grep -n. It returns path:line number:text, in path order, with no ranking. It "
                "matches only the characters that you write, never a synonym: join other words "
                "and spellings with |, for example refund|reimburse|money back."
            ),
            parameters_schema={
                "type": "object",
                "properties": {
                    "pattern": {"type": "string", "description": "The regular expression"},
                    "glob": {
                        "type": "string",
                        "description": (
                            "Search only the files whose path matches, e.g. *.csv.md or policies/**"
                        ),
                    },
                    "ignore_case": {
                        "type": "boolean",
                        "description": "Match capital and small letters alike, like grep -i",
                        "default": False,
                    },
                    "context_lines": {
                        "type": "integer",
                        "description": "Lines to show before and after each match, like grep -C",
                        "default": 0,
                        "minimum": 0,
                        "maximum": MAXIMUM_CONTEXT_LINES,
                    },
                    "output": {
                        "type": "string",
                        "enum": ["lines", "files"],
                        "description": (
                            "lines shows the matching lines; files shows only each path and its "
                            "count of matching lines"
                        ),
                        "default": "lines",
                    },
                },
                "required": ["pattern"],
            },
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        grep = GrepArguments.model_validate(arguments)
        if _calls_itself(grep.pattern):
            return failed_output(RECURSION_REFUSED)
        try:
            pattern = regex.compile(grep.pattern, regex.IGNORECASE if grep.ignore_case else 0)
        # The library raises a RuntimeError when a number in the pattern is too large.
        except (regex.error, RuntimeError, OverflowError) as error:
            return failed_output(f"invalid pattern: {error}")
        files = [
            file
            for file in await self._files.visible(context)
            if grep.glob is None or matches_glob(file.path, grep.glob)
        ]
        with measure_latency("tool_read"):
            return await run_blocking(
                BlockingPool.FILES_AND_CPU,
                _search_output,
                files,
                pattern,
                grep,
                context.max_result_characters,
            )
