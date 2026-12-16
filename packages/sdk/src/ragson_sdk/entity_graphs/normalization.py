from collections.abc import Iterable, Sequence

from pydantic import JsonValue

from ragson_sdk.entity_graphs.schemas import ChunkExtraction, FactParts

MAXIMUM_ENTITIES_PER_CHUNK = 60
MAXIMUM_FACTS_PER_CHUNK = 60
# A longer text is a sentence, not a name. The limit also keeps a name inside an index key.
MAXIMUM_NAME_CHARACTERS = 200
FACT_PART_COUNT = 3
FACT_KEYS = ("subject", "predicate", "object")
WRAPPING_CHARACTERS = " \t\n\"'`\u201c\u201d\u2018\u2019\u00ab\u00bb,;:"


def cleaned_extraction(
    chunk_key: str, *, entities: Iterable[JsonValue], facts: Iterable[JsonValue]
) -> ChunkExtraction:
    """Keeps every usable part of an answer, so one bad fact costs one fact."""
    clean_facts = tuple(
        dict.fromkeys(fact for value in facts if (fact := _clean_fact(value)) is not None)
    )[:MAXIMUM_FACTS_PER_CHUNK]
    named_entities = [name for value in entities if (name := _clean_name(value))]
    fact_ends = [end for subject, _, object_name in clean_facts for end in (subject, object_name)]
    # A fact keeps both its ends even when the chunk names more entities than the limit.
    return ChunkExtraction(
        chunk_key=chunk_key,
        entities=tuple(dict.fromkeys((*named_entities[:MAXIMUM_ENTITIES_PER_CHUNK], *fact_ends))),
        facts=clean_facts,
    )


def _clean_fact(value: JsonValue) -> FactParts | None:
    parts = _clean_parts(value)
    if len(parts) != FACT_PART_COUNT:
        return None
    subject, predicate, object_name = parts
    is_complete = bool(subject and predicate and object_name)
    return (subject, predicate, object_name) if is_complete else None


def _clean_parts(value: JsonValue) -> Sequence[str]:
    if isinstance(value, dict):
        return [_clean_name(value.get(key)) for key in FACT_KEYS]
    if isinstance(value, list):
        return [_clean_name(part) for part in value]
    return ()


def _clean_name(value: JsonValue) -> str:
    """An empty text for anything that is not a usable name."""
    if not isinstance(value, str):
        return ""
    name = " ".join(value.split()).strip(WRAPPING_CHARACTERS)
    return name if len(name) <= MAXIMUM_NAME_CHARACTERS else ""
