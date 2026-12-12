"""Regenerate ragson_server's bundled model benchmark snapshot.

Run with `make refresh-model-benchmarks`. LLM scores are never written here: the Artificial
Analysis terms forbid storing them, so the server reads them live from OpenRouter instead.
"""

from datetime import date
from pathlib import Path
from urllib.parse import quote

import httpx
from pydantic import BaseModel, ConfigDict, Field

from ragson_server.infrastructure.catalogs.schemas import ModelBenchmark, ModelBenchmarkSnapshot
from ragson_server.logging_config import configure_logging, get_logger

logger = get_logger(__name__)

SNAPSHOT_PATH = (
    Path(__file__).resolve().parents[1]
    / "src/ragson_server/infrastructure/catalogs/model_benchmark_snapshot.json"
)
REQUEST_TIMEOUT_SECONDS = 60.0
PERCENT = 100
SCORE_DECIMAL_PLACES = 2
SNAPSHOT_JSON_INDENT = 2

MTEB_SCORES_URL = "https://mteb-leaderboard-backend.hf.space/v1/benchmarks/{benchmark}/scores"
MTEB_LEADERBOARD_URL = "https://huggingface.co/spaces/mteb/leaderboard"
MTEB_BENCHMARKS = ("MTEB(Multilingual, v2)", "MTEB(eng, v2)")
MTEB_RETRIEVAL_TASK_TYPE = "Retrieval"
EMBEDDING_ALIASES = {
    "text-embedding-3-small": "openai/text-embedding-3-small",
    "text-embedding-3-large": "openai/text-embedding-3-large",
    "embed-english-v3.0": "Cohere/Cohere-embed-english-v3.0",
    "embed-english-light-v3.0": "Cohere/Cohere-embed-english-light-v3.0",
    "embed-multilingual-v3.0": "Cohere/Cohere-embed-multilingual-v3.0",
    "embed-multilingual-light-v3.0": "Cohere/Cohere-embed-multilingual-light-v3.0",
    "embed-v4.0": "Cohere/Cohere-embed-v4.0",
    "voyage-3": "mongodb/voyage-3",
    "voyage-3-lite": "mongodb/voyage-3-lite",
    "voyage-3.5": "mongodb/voyage-3.5",
    "gemini-embedding-001": "google/gemini-embedding-001",
    "jina-embeddings-v3": "jinaai/jina-embeddings-v3",
}

ETTIN_SOURCE_URL = "https://huggingface.co/blog/ettin-reranker"
ETTIN_RETRIEVED_ON = date(2026, 10, 23)
ETTIN_RERANK_SCORES = {
    "BAAI/bge-reranker-v2-m3": 55.26,
    "cross-encoder/ms-marco-MiniLM-L-6-v2": 50.82,
    "mixedbread-ai/mxbai-rerank-base-v1": 48.65,
}
AGENTSET_SOURCE_URL = "https://agentset.ai/rerankers"
AGENTSET_RETRIEVED_ON = date(2026, 2, 15)
AGENTSET_ELO_SCORES = {
    "rerank-v3.5": 1451,
    "rerank-v4.0-pro": 1629,
    "rerank-v4.0-fast": 1510,
    "rerank-2.5": 1544,
    "rerank-2.5-lite": 1520,
    "jina-reranker-v2-base-multilingual": 1327,
}

JEVBENCH_VERSION = "v1.6.1"
JEVBENCH_URL = f"https://benchmarkheaven.com/api/decision-results/jevbench/{JEVBENCH_VERSION}/json"
JEVBENCH_SOURCE_URL = "https://benchmarkheaven.com"
# typesafe/jev-1.14 is unmeasured; it must never inherit 1.13's score.
JEVBENCH_ALIASES = {"jev-1.13.0": ("typesafe/jev-1.13", "jev-1.13.0")}


class _MtebModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    name: str


class _MtebRow(BaseModel):
    model_config = ConfigDict(frozen=True)

    model: _MtebModel
    scores_by_task_type: dict[str, float | None] = Field(alias="scoresByTaskType")


class _MtebScores(BaseModel):
    model_config = ConfigDict(frozen=True)

    rows: tuple[_MtebRow, ...]


class _JevBenchRow(BaseModel):
    model_config = ConfigDict(frozen=True)

    key: str
    composite: float | None


class _JevBenchResults(BaseModel):
    model_config = ConfigDict(frozen=True)

    rows: tuple[_JevBenchRow, ...]


def _fetch(client: httpx.Client, url: str) -> bytes:
    response = client.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
    response.raise_for_status()
    return response.content


def _mteb_retrieval_scores(client: httpx.Client) -> dict[str, tuple[str, float]]:
    scores_by_model: dict[str, tuple[str, float]] = {}
    for benchmark in MTEB_BENCHMARKS:
        url = MTEB_SCORES_URL.format(benchmark=quote(benchmark))
        for row in _MtebScores.model_validate_json(_fetch(client, url)).rows:
            retrieval_score = row.scores_by_task_type.get(MTEB_RETRIEVAL_TASK_TYPE)
            if retrieval_score is not None:
                scores_by_model.setdefault(row.model.name, (benchmark, retrieval_score))
    return scores_by_model


def _embedding_benchmarks(client: httpx.Client, today: date) -> dict[str, ModelBenchmark]:
    scores_by_model = _mteb_retrieval_scores(client)
    benchmarks_by_mteb_name = {
        model_name: ModelBenchmark(
            name="mteb_retrieval",
            label=f"{benchmark} Retrieval · nDCG@10",
            value=round(retrieval_score * PERCENT, SCORE_DECIMAL_PLACES),
            source_label="MTEB",
            source_url=MTEB_LEADERBOARD_URL,
            retrieved_on=today,
        )
        for model_name, (benchmark, retrieval_score) in scores_by_model.items()
    }
    benchmarks_by_listed_id = {
        listed_id: benchmarks_by_mteb_name[mteb_name]
        for listed_id, mteb_name in EMBEDDING_ALIASES.items()
        if mteb_name in benchmarks_by_mteb_name
    }
    return {**benchmarks_by_mteb_name, **benchmarks_by_listed_id}


def _rerank_benchmarks() -> dict[str, ModelBenchmark]:
    ettin = {
        model_id: ModelBenchmark(
            name="ettin_rerank",
            label="MTEB(eng, v2) Retrieval after reranking · nDCG@10",
            value=score,
            source_label="Ettin reranker study",
            source_url=ETTIN_SOURCE_URL,
            retrieved_on=ETTIN_RETRIEVED_ON,
        )
        for model_id, score in ETTIN_RERANK_SCORES.items()
    }
    agentset = {
        model_id: ModelBenchmark(
            name="agentset_elo",
            label="Agentset reranker ELO",
            value=elo,
            source_label="Agentset",
            source_url=AGENTSET_SOURCE_URL,
            retrieved_on=AGENTSET_RETRIEVED_ON,
        )
        for model_id, elo in AGENTSET_ELO_SCORES.items()
    }
    return {**ettin, **agentset}


def _decision_benchmarks(client: httpx.Client, today: date) -> dict[str, ModelBenchmark]:
    results = _JevBenchResults.model_validate_json(_fetch(client, JEVBENCH_URL))
    composites = {row.key: row.composite for row in results.rows if row.composite is not None}
    return {
        model_id: ModelBenchmark(
            name="jevbench",
            label="JevBench composite",
            value=round(composites[jevbench_key], SCORE_DECIMAL_PLACES),
            benchmark_version=JEVBENCH_VERSION,
            source_label="JevBench (Benchmark Heaven)",
            source_url=JEVBENCH_SOURCE_URL,
            retrieved_on=today,
        )
        for jevbench_key, model_ids in JEVBENCH_ALIASES.items()
        for model_id in model_ids
        if jevbench_key in composites
    }


def main() -> None:
    configure_logging("development")
    today = date.today()
    with httpx.Client() as client:
        benchmarks_by_model_id = {
            **_embedding_benchmarks(client, today),
            **_rerank_benchmarks(),
            **_decision_benchmarks(client, today),
        }
    snapshot = ModelBenchmarkSnapshot(
        generated_on=today, models=dict(sorted(benchmarks_by_model_id.items()))
    )
    SNAPSHOT_PATH.write_text(
        snapshot.model_dump_json(indent=SNAPSHOT_JSON_INDENT) + "\n", encoding="utf-8"
    )
    logger.info(
        "model_benchmark_snapshot_written",
        models=len(benchmarks_by_model_id),
        path=str(SNAPSHOT_PATH),
    )


if __name__ == "__main__":
    main()
