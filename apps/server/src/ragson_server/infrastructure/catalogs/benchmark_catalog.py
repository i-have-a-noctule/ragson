from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec, OfficialBenchmarkName

BENCHMARK_REPOSITORY = "ragson-oficial/benchmarks"
# Until `make build-benchmarks ARGS=--publish` runs once, this follows the branch; then pin the
# commit it prints, so every install reads the same files.
BENCHMARK_REVISION = "main"

BENCHMARK_CATALOG: tuple[BenchmarkSpec, ...] = (
    BenchmarkSpec(
        benchmark_id=OfficialBenchmarkName.MULTIHOP_RAG,
        knowledge_base_id="benchmark_multihop_rag",
        title="MultiHop-RAG",
        description=(
            "News articles from late 2023, and questions that need two or more of them to answer."
        ),
        license="ODC-BY 1.0",
        attribution=(
            "MultiHop-RAG by Yixuan Tang and Yi Yang (2024), shared under the ODC-BY 1.0 license."
        ),
        source_url="https://huggingface.co/datasets/yixuantt/MultiHopRAG",
        documentation_url="https://arxiv.org/abs/2401.15391",
        repository_id=BENCHMARK_REPOSITORY,
        revision=BENCHMARK_REVISION,
        document_count=609,
        case_count=2556,
        approximate_tokens=1_630_000,
        download_bytes=4_170_000,
    ),
    BenchmarkSpec(
        benchmark_id=OfficialBenchmarkName.FRAMES,
        knowledge_base_id="benchmark_frames",
        title="FRAMES",
        description=(
            "Wikipedia articles at a fixed revision, and questions that combine facts, numbers "
            "and dates from several of them."
        ),
        license="Apache 2.0 (questions), CC BY-SA 4.0 (Wikipedia text)",
        attribution=(
            "FRAMES by Krishna et al. (Google, 2024), shared under Apache 2.0. The articles are "
            "Wikipedia text, shared under CC BY-SA 4.0."
        ),
        source_url="https://huggingface.co/datasets/google/frames-benchmark",
        documentation_url="https://arxiv.org/abs/2409.12941",
        repository_id=BENCHMARK_REPOSITORY,
        revision=BENCHMARK_REVISION,
        document_count=2474,
        case_count=824,
        approximate_tokens=21_000_000,
        download_bytes=41_000_000,
    ),
)
