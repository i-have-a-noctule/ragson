from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel, Score

# Subject, predicate, object.
FactParts = tuple[str, str, str]


class ExtractionSource(FrozenModel):
    """The part of a chunk that a model or an agent reads to find its facts."""

    chunk_key: str
    title: str
    heading: str | None = None
    text: str


class ChunkExtraction(FrozenModel):
    chunk_key: str
    entities: tuple[str, ...] = ()
    facts: tuple[FactParts, ...] = ()


class GraphPassage(FrozenModel):
    """A chunk of the index, with the entities it names."""

    chunk_id: str
    concept_path: str
    entities: tuple[str, ...] = ()


class GraphFact(FrozenModel):
    fact_id: str
    subject: str
    predicate: str
    object: str
    occurrences: int = Field(default=1, ge=1)

    @property
    def text(self) -> str:
        return f"{self.subject} {self.predicate} {self.object}"


class SimilarEntities(FrozenModel):
    first: str
    second: str
    score: Score


class EntityGraph(FrozenModel):
    passages: tuple[GraphPassage, ...]
    facts: tuple[GraphFact, ...] = ()
    similar: tuple[SimilarEntities, ...] = ()

    @property
    def entities(self) -> tuple[str, ...]:
        """Every entity once, in the order the passages name them."""
        return tuple(
            dict.fromkeys(
                (
                    *(entity for passage in self.passages for entity in passage.entities),
                    *(end for fact in self.facts for end in (fact.subject, fact.object)),
                )
            )
        )
