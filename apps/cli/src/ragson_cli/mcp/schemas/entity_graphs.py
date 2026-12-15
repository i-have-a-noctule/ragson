from pydantic import Field

from ragson_cli.mcp.schemas.common import ApiReadModel, ProgressView, ToolOutput

MAXIMUM_ENTITIES_PER_CHUNK = 60
MAXIMUM_FACTS_PER_CHUNK = 60

# Subject, predicate, object.
Fact = tuple[str, str, str]


class GraphIndex(ToolOutput):
    """A ready index, named as get_knowledge_base lists it."""

    knowledge_base_id: str = Field(min_length=1)
    index_id: str = Field(min_length=1)
    embedding_model: str = Field(min_length=1)
    vector_store_connection_id: str = Field(min_length=1)


class BatchChunk(ApiReadModel):
    chunk_key: str
    title: str
    heading: str | None = None
    text: str


class ReservedBatch(ApiReadModel):
    batch_id: str | None
    chunks: list[BatchChunk]
    remaining: int
    reserved_elsewhere: int


class EntityGraphBatch(ToolOutput):
    batch_id: str | None = Field(description="None when no chunk is free.")
    rules: str
    chunks: list[BatchChunk]
    remaining: int = Field(description="The chunks with no facts yet, this batch included.")
    reserved_elsewhere: int
    next_step: str


class ChunkFacts(ToolOutput):
    chunk_key: str = Field(description="Copy it from the batch.")
    entities: list[str] = Field(default_factory=list[str], max_length=MAXIMUM_ENTITIES_PER_CHUNK)
    facts: list[Fact] = Field(
        default_factory=list[Fact],
        max_length=MAXIMUM_FACTS_PER_CHUNK,
        description="Each fact is [subject, predicate, object].",
    )


class RejectedFacts(ApiReadModel):
    chunk_key: str
    reason: str


class SavedBatch(ApiReadModel):
    saved: int
    rejected: list[RejectedFacts]
    remaining: int


class BatchReceipt(ToolOutput):
    saved: int
    rejected: list[RejectedFacts]
    remaining: int
    next_step: str


class EntityGraphView(ApiReadModel):
    """The entity graph of one index. A contender on entity_graph needs the status ready."""

    status: str
    entities: int = 0
    facts: int = 0
    error: str | None = None


class EntityGraphDetail(EntityGraphView):
    chunks_total: int
    chunks_extracted: int
    model_calls: int
    progress: ProgressView | None = None
