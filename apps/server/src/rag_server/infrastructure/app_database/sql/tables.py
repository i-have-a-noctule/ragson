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
    CheckConstraint("source IN ('user', 'seed', 'generated')", name="testsets_source_check"),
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
