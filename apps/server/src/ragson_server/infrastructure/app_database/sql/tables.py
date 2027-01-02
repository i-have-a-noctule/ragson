from sqlalchemy import (
    CheckConstraint,
    Column,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Table,
    Text,
)

from ragson_server.infrastructure.app_database.schemas import TESTSET_SOURCES

METADATA = MetaData()


def testset_source_condition() -> str:
    allowed_sources = ", ".join(f"'{source}'" for source in TESTSET_SOURCES)
    return f"source IN ({allowed_sources})"


TESTSETS = Table(
    "testsets",
    METADATA,
    Column("testset_id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("description", Text, nullable=False),
    Column("source", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
    Column("generation", Text, nullable=True),
    CheckConstraint(testset_source_condition(), name="testsets_source_check"),
)
Index("testsets_by_name", TESTSETS.c.name)

TESTSET_CASES = Table(
    "testset_cases",
    METADATA,
    Column("testset_id", Text, ForeignKey("testsets.testset_id"), primary_key=True),
    Column("case_id", Text, primary_key=True),
    Column("position", Integer, nullable=False),
    Column("question", Text, nullable=False),
    Column("expected_answer", Text, nullable=False),
    Column("category", Text),
    Column("expected_source_paths", Text, nullable=False),
    Column("source_page", Integer),
)

TESTSET_KNOWLEDGE_BASES = Table(
    "testset_knowledge_bases",
    METADATA,
    Column("testset_id", Text, ForeignKey("testsets.testset_id"), primary_key=True),
    Column("knowledge_base_id", Text, primary_key=True),
)
Index("testset_knowledge_bases_by_knowledge_base", TESTSET_KNOWLEDGE_BASES.c.knowledge_base_id)

EXPERIMENTS = Table(
    "experiments",
    METADATA,
    Column("experiment_id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("testset_id", Text, nullable=False),
    Column("testset_name", Text),
    Column("knowledge_base_id", Text),
    Column("status", Text, nullable=False),
    Column("strategies", Text, nullable=False),
    Column("contender_names", Text),
    Column("created_at", Text, nullable=False),
    Column("finished_at", Text),
    Column("payload", Text, nullable=False),
)
Index("experiments_by_created_at", EXPERIMENTS.c.created_at.desc())

EXPERIMENT_RUNS = Table(
    "experiment_runs",
    METADATA,
    Column("experiment_id", Text, primary_key=True),
    Column("case_position", Integer, primary_key=True),
    Column("run_position", Integer, primary_key=True),
    Column("payload", Text, nullable=False),
)

PENDING_INDEX_BUILDS = Table(
    "pending_index_builds",
    METADATA,
    Column("knowledge_base_id", Text, primary_key=True),
    Column("embedding_model", Text, primary_key=True),
    Column("index_id", Text, primary_key=True),
    Column("payload", Text, nullable=False),
)

EMBEDDING_BATCH_CHECKPOINTS = Table(
    "embedding_batch_checkpoints",
    METADATA,
    Column("collection", Text, primary_key=True),
    Column("payload", Text, nullable=False),
)

PENDING_TESTSET_GENERATIONS = Table(
    "pending_testset_generations",
    METADATA,
    Column("generation_id", Text, primary_key=True),
    Column("payload", Text, nullable=False),
)

TESTSET_GENERATION_CHECKPOINTS = Table(
    "testset_generation_checkpoints",
    METADATA,
    Column("generation_id", Text, primary_key=True),
    Column("payload", Text, nullable=False),
)

MCP_CLIENTS = Table(
    "mcp_clients",
    METADATA,
    Column("client_name", Text, primary_key=True),
    Column("client_version", Text),
    Column("first_seen_at", Text, nullable=False),
    Column("last_seen_at", Text, nullable=False),
)

APP_SETTINGS = Table(
    "app_settings",
    METADATA,
    Column("name", Text, primary_key=True),
    Column("value", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)

SAVED_PROMPTS = Table(
    "saved_prompts",
    METADATA,
    Column("prompt_id", Text, primary_key=True),
    Column("name", Text, nullable=False, unique=True),
    Column("description", Text, nullable=False),
    Column("text", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)

SAVED_EVALUATORS = Table(
    "saved_evaluators",
    METADATA,
    Column("evaluator_id", Text, primary_key=True),
    Column("name", Text, nullable=False, unique=True),
    Column("description", Text, nullable=False),
    Column("instruction", Text, nullable=False),
    Column("pass_criterion", Text, nullable=False),
    Column("fail_criterion", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)

JUDGE_PROMPTS = Table(
    "judge_prompts",
    METADATA,
    Column("criterion", Text, primary_key=True),
    Column("instructions", Text, nullable=False),
    Column("pass_criterion", Text, nullable=False),
    Column("fail_criterion", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)

DEFAULT_INDEXES = Table(
    "default_indexes",
    METADATA,
    Column("knowledge_base_id", Text, primary_key=True),
    Column("vector_store_connection_id", Text, nullable=False),
    Column("embedding_model", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)

CHUNK_CONTEXTS = Table(
    "chunk_contexts",
    METADATA,
    Column("context_key", Text, primary_key=True),
    Column("context", Text, nullable=False),
)

ENTITY_EXTRACTIONS = Table(
    "entity_extractions",
    METADATA,
    Column("chunk_key", Text, primary_key=True),
    Column("extractor", Text, nullable=False),
    Column("payload", Text, nullable=False),
)

ENTITY_GRAPHS = Table(
    "entity_graphs",
    METADATA,
    Column("graph_id", Text, primary_key=True),
    Column("knowledge_base_id", Text, nullable=False),
    Column("payload", Text, nullable=False),
)

LEGACY_METADATA = MetaData()

LEGACY_EVALUATION_DATASETS = Table(
    "evaluation_datasets",
    LEGACY_METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("knowledge_base_id", Text, nullable=False),
    Column("payload", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)
