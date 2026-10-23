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

METADATA = MetaData()

EXECUTIONS = Table(
    "executions",
    METADATA,
    Column("execution_id", Text, primary_key=True),
    Column("kind", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("question", Text, nullable=False),
    Column("knowledge_base_ids", Text, nullable=False),
    Column("strategies", Text, nullable=False),
    Column("index_ids", Text, nullable=False),
    Column("run_count", Integer, nullable=False),
    Column("scored_count", Integer, nullable=False),
    Column("passed_count", Integer, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("finished_at", Text),
    Column("payload", Text, nullable=False),
    CheckConstraint("kind IN ('batch', 'evaluation', 'single')", name="executions_kind_check"),
)
Index("executions_by_created_at", EXECUTIONS.c.created_at.desc())

DATASETS = Table(
    "datasets",
    METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("description", Text, nullable=False),
    Column("source", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
    Column("generation", Text, nullable=True),
    CheckConstraint("source IN ('user', 'seed', 'generated')", name="datasets_source_check"),
)
Index("datasets_by_name", DATASETS.c.name)

DATASET_CASES = Table(
    "dataset_cases",
    METADATA,
    Column("dataset_id", Text, ForeignKey("datasets.dataset_id"), primary_key=True),
    Column("case_id", Text, primary_key=True),
    Column("position", Integer, nullable=False),
    Column("question", Text, nullable=False),
    Column("expected_answer", Text, nullable=False),
    Column("category", Text),
    Column("expected_source_paths", Text, nullable=False),
)

DATASET_KNOWLEDGE_BASES = Table(
    "dataset_knowledge_bases",
    METADATA,
    Column("dataset_id", Text, ForeignKey("datasets.dataset_id"), primary_key=True),
    Column("knowledge_base_id", Text, primary_key=True),
)
Index("dataset_knowledge_bases_by_knowledge_base", DATASET_KNOWLEDGE_BASES.c.knowledge_base_id)

EXPERIMENTS = Table(
    "experiments",
    METADATA,
    Column("experiment_id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("dataset_id", Text, nullable=False),
    Column("dataset_name", Text),
    Column("knowledge_base_id", Text),
    Column("status", Text, nullable=False),
    Column("strategies", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("finished_at", Text),
    Column("payload", Text, nullable=False),
)
Index("experiments_by_created_at", EXPERIMENTS.c.created_at.desc())

LEGACY_METADATA = MetaData()

LEGACY_EVALUATION_DATASETS = Table(
    "evaluation_datasets",
    LEGACY_METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("knowledge_base_id", Text, nullable=False),
    Column("payload", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)
