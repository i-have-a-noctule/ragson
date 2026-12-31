from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from fnmatch import fnmatchcase
from posixpath import basename

from ragson_sdk.answering.prompts import MAX_ANSWER_PASSAGE_CHARACTERS
from ragson_sdk.chunks.building import concept_attributes_of, text_content_hash
from ragson_sdk.chunks.schemas import (
    AgentToolName,
    ConceptAttributes,
    ConceptFilter,
    RetrievedChunk,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.schemas import ConceptDoc, LocatedConcept
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.results import synthetic_chunk

PATH_SEPARATOR = "/"
ANY_FOLDERS = "**"
CURRENT_FOLDER = "./"
MAXIMUM_GLOB_CHARACTERS = 200
CONTENT_HASH_CHARACTERS = 12


@dataclass(frozen=True, slots=True)
class KnowledgeFile:
    """A document as the agent sees it: a text file with its front matter, then its text."""

    knowledge_base_id: str
    path: str
    concept: ConceptAttributes
    lines: tuple[str, ...]


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _front_matter(concept: ConceptDoc, now: datetime) -> tuple[str, ...]:
    fields = (
        ("title", concept.title),
        ("description", concept.description or ""),
        ("type", concept.concept_type),
        ("tags", ", ".join(concept.tags)),
        ("status", concept.status),
        ("trust", concept.trust_tier),
        ("stale", "yes" if concept.is_stale(now) else "no"),
    )
    return ("---", *(f"{name}: {_one_line(text)}" for name, text in fields if text), "---")


def _visible_files(
    concepts: Sequence[LocatedConcept], concept_filter: ConceptFilter | None
) -> tuple[KnowledgeFile, ...]:
    now = datetime.now(UTC)
    files: list[KnowledgeFile] = []
    for located in concepts:
        concept = located.concept
        attributes = concept_attributes_of(concept)
        is_outside_filter = concept_filter is not None and not concept_filter.allows(
            attributes, concept.path, now=now
        )
        if is_outside_filter:
            continue
        files.append(
            KnowledgeFile(
                knowledge_base_id=located.knowledge_base_id,
                path=concept.path,
                concept=attributes,
                lines=(*_front_matter(concept, now), *concept.body.splitlines()),
            )
        )
    return tuple(files)


class KnowledgeFiles:
    """The files of the knowledge bases of a question, in path order, inside its filter."""

    def __init__(self, *, concept_lookup: ConceptLookup) -> None:
        self._concept_lookup = concept_lookup

    async def visible(self, context: AgentToolContext) -> tuple[KnowledgeFile, ...]:
        concepts = await self._concept_lookup.concepts_of(context.knowledge_base_ids)
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, _visible_files, concepts, context.concept_filter
        )


def _segments_match(segments: Sequence[str], patterns: Sequence[str]) -> bool:
    """Tracks every position a pattern can reach, so many `**` never multiply the work."""
    reached: set[int] = {0}
    for pattern in patterns:
        if not reached:
            return False
        if pattern == ANY_FOLDERS:
            reached = set(range(min(reached), len(segments) + 1))
        else:
            reached = {
                position + 1
                for position in reached
                if position < len(segments) and fnmatchcase(segments[position], pattern)
            }
    return len(segments) in reached


def matches_glob(path: str, pattern: str) -> bool:
    """As `rg --glob`: a pattern with no slash matches the file name in any folder.

    An empty pattern is no filter: models fill an optional argument with an empty text.
    """
    pattern = pattern.removeprefix(CURRENT_FOLDER) or ANY_FOLDERS
    if PATH_SEPARATOR not in pattern:
        return pattern == ANY_FOLDERS or fnmatchcase(basename(path), pattern)
    return _segments_match(
        path.split(PATH_SEPARATOR), pattern.strip(PATH_SEPARATOR).split(PATH_SEPARATOR)
    )


def passages_read(
    file: KnowledgeFile, text: str, *, found_by: AgentToolName
) -> tuple[RetrievedChunk, ...]:
    """The text the agent read, in passages that the judge reads whole."""
    parts = [
        text[start : start + MAX_ANSWER_PASSAGE_CHARACTERS]
        for start in range(0, len(text), MAX_ANSWER_PASSAGE_CHARACTERS)
    ]
    return tuple(
        synthetic_chunk(
            chunk_id=f"{file.path}::{text_content_hash(part)[:CONTENT_HASH_CHARACTERS]}",
            knowledge_base_id=file.knowledge_base_id,
            concept_path=file.path,
            text=part,
            concept=file.concept,
            found_by=found_by,
        )
        for part in parts
        if part.strip()
    )
