import asyncio
import json

import pytest

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.entity_graphs.errors import EntityGraphStoppedError
from ragson_sdk.entity_graphs.extraction import (
    EntityExtractor,
    InMemoryEntityExtractionCache,
    extraction_source_of,
)
from ragson_sdk.entity_graphs.normalization import cleaned_extraction
from ragson_sdk.testing.language_models import ScriptedLanguageModel

CHUNK = Chunk(
    chunk_id="a#0",
    knowledge_base_id="kb",
    concept_path="a.md",
    ordinal=0,
    heading_path="History",
    text="IBM bought Red Hat in 2019.",
    content_hash="hash",
)
SOURCE = extraction_source_of(CHUNK)
ENTITIES = json.dumps(["IBM", "Red Hat"])
FACTS = json.dumps([["IBM", "bought", "Red Hat"]])


def _extractor(
    contents: list[str], cache: InMemoryEntityExtractionCache
) -> tuple[EntityExtractor, ScriptedLanguageModel]:
    model = ScriptedLanguageModel(contents)
    return EntityExtractor(language_model=model, cache=cache), model


async def test_the_second_call_gets_the_chunk_and_the_entities_of_the_first() -> None:
    cache = InMemoryEntityExtractionCache()
    extractor, model = _extractor([ENTITIES, FACTS], cache)
    updates: list[ProgressUpdate] = []

    usage = await extractor.extract_missing([SOURCE], progress=updates.append)

    assert cache.extractions[SOURCE.chunk_key].facts == (("IBM", "bought", "Red Hat"),)
    assert usage.calls == 2
    assert [(update.done, update.total) for update in updates] == [(0, 1), (1, 1)]
    instruction, data = model.requests[1].messages
    assert "- Red Hat" in (data.content or "")
    assert SOURCE.text in (data.content or "")
    assert SOURCE.text not in (instruction.content or "")


async def test_a_second_run_makes_no_model_call() -> None:
    cache = InMemoryEntityExtractionCache()
    first, _ = _extractor([ENTITIES, FACTS], cache)
    await first.extract_missing([SOURCE, SOURCE])
    second, model = _extractor([], cache)

    await second.extract_missing([SOURCE])

    assert model.requests == []


async def test_an_unreadable_answer_is_not_saved_and_does_not_stop_the_run() -> None:
    cache = InMemoryEntityExtractionCache()
    extractor, _ = _extractor(["no list here", "sorry"], cache)

    await extractor.extract_missing([SOURCE])

    assert cache.extractions == {}


async def test_a_cut_facts_answer_is_not_saved_so_a_later_build_reads_the_chunk_again() -> None:
    cache = InMemoryEntityExtractionCache()
    cut_extractor, _ = _extractor([ENTITIES, '[["IBM", "bought", "Red'], cache)
    await cut_extractor.extract_missing([SOURCE])
    assert cache.extractions == {}

    extractor, _ = _extractor([ENTITIES, FACTS], cache)
    await extractor.extract_missing([SOURCE])

    assert cache.extractions[SOURCE.chunk_key].facts == (("IBM", "bought", "Red Hat"),)


async def test_a_chunk_without_a_fact_is_saved_so_it_is_paid_for_once() -> None:
    cache = InMemoryEntityExtractionCache()
    extractor, _ = _extractor(["[]", "[]"], cache)

    await extractor.extract_missing([SOURCE])

    assert cache.extractions[SOURCE.chunk_key].entities == ()


async def test_a_stop_request_ends_the_run_before_the_next_group() -> None:
    extractor, model = _extractor([], InMemoryEntityExtractionCache())
    stop_requested = asyncio.Event()
    stop_requested.set()

    with pytest.raises(EntityGraphStoppedError):
        await extractor.extract_missing([SOURCE], stop_requested=stop_requested)

    assert model.requests == []


def test_a_bad_fact_costs_one_fact() -> None:
    extraction = cleaned_extraction(
        "key",
        entities=[" IBM ", "", 7, "IBM"],
        facts=[
            ["IBM", "bought", "  Red   Hat,"],
            ["IBM", "bought"],
            ["IBM", "", "Red Hat"],
            "IBM bought Red Hat",
            {"subject": "IBM", "predicate": "hired", "object": "Ana"},
        ],
    )

    assert extraction.facts == (("IBM", "bought", "Red Hat"), ("IBM", "hired", "Ana"))
    assert extraction.entities == ("IBM", "Red Hat", "Ana")


def test_the_same_text_under_another_heading_is_another_chunk() -> None:
    other = extraction_source_of(CHUNK.model_copy(update={"heading_path": "Products"}))

    assert other.chunk_key != SOURCE.chunk_key
