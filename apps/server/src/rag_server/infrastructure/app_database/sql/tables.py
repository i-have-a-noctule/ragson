from sqlalchemy import CheckConstraint, Column, Index, Integer, MetaData, Table, Text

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

EVALUATION_DATASETS = Table(
    "evaluation_datasets",
    METADATA,
    Column("dataset_id", Text, primary_key=True),
    Column("knowledge_base_id", Text, nullable=False),
    Column("payload", Text, nullable=False),
    Column("updated_at", Text, nullable=False),
)

EXPERIMENTS = Table(
    "experiments",
    METADATA,
    Column("experiment_id", Text, primary_key=True),
    Column("name", Text, nullable=False),
    Column("dataset_id", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("strategies", Text, nullable=False),
    Column("created_at", Text, nullable=False),
    Column("finished_at", Text),
    Column("payload", Text, nullable=False),
)
Index("experiments_by_created_at", EXPERIMENTS.c.created_at.desc())
