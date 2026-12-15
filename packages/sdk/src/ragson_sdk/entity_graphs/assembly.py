from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from hashlib import sha256

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.entity_graphs.extraction import extraction_source_of
from ragson_sdk.entity_graphs.schemas import (
    ChunkExtraction,
    EntityGraph,
    FactParts,
    GraphFact,
    GraphPassage,
)

FACT_ID_LENGTH = 32
FACT_ID_SEPARATOR = "\x00"


def assembled_graph(
    chunks: Sequence[Chunk], extractions: Mapping[str, ChunkExtraction]
) -> EntityGraph:
    """Joins the extractions of the chunks. A chunk with no extraction has no entity.

    It has no similar entities yet, because those need the vectors of the names.
    """
    extraction_by_chunk_id = {
        chunk.chunk_id: extractions.get(extraction_source_of(chunk).chunk_key) for chunk in chunks
    }
    spelling = _spelling_by_key([found for found in extraction_by_chunk_id.values() if found])
    passages: list[GraphPassage] = []
    facts_by_key: dict[FactParts, FactParts] = {}
    chunk_ids_by_fact: defaultdict[FactParts, set[str]] = defaultdict(set)
    for chunk in chunks:
        extraction = extraction_by_chunk_id[chunk.chunk_id]
        entities = extraction.entities if extraction else ()
        passages.append(
            GraphPassage(
                chunk_id=chunk.chunk_id,
                concept_path=chunk.concept_path,
                entities=tuple(dict.fromkeys(spelling[entity.casefold()] for entity in entities)),
            )
        )
        for subject, predicate, object_name in extraction.facts if extraction else ():
            fact = (spelling[subject.casefold()], predicate, spelling[object_name.casefold()])
            fact_key = (subject.casefold(), predicate.casefold(), object_name.casefold())
            facts_by_key.setdefault(fact_key, fact)
            chunk_ids_by_fact[fact_key].add(chunk.chunk_id)
    return EntityGraph(
        passages=tuple(passages),
        facts=tuple(
            GraphFact(
                fact_id=_fact_id(fact_key),
                subject=subject,
                predicate=predicate,
                object=object_name,
                occurrences=len(chunk_ids_by_fact[fact_key]),
            )
            for fact_key, (subject, predicate, object_name) in facts_by_key.items()
        ),
    )


def _spelling_by_key(extractions: Sequence[ChunkExtraction]) -> dict[str, str]:
    """The most frequent spelling of each name, so "IBM" and "ibm" are one entity."""
    spellings: defaultdict[str, Counter[str]] = defaultdict(Counter)
    for extraction in extractions:
        fact_ends = (end for subject, _, name in extraction.facts for end in (subject, name))
        for entity in (*extraction.entities, *fact_ends):
            spellings[entity.casefold()][entity] += 1
    return {key: counted.most_common(1)[0][0] for key, counted in spellings.items()}


def _fact_id(fact_key: FactParts) -> str:
    return sha256(FACT_ID_SEPARATOR.join(fact_key).encode()).hexdigest()[:FACT_ID_LENGTH]
