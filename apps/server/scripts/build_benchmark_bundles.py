"""Build the official benchmark bundles that `GET /benchmarks` installs.

Run with `make build-benchmarks`. With `--publish`, the folder goes to the Hugging Face dataset
repository, and the printed commit is the revision to pin in `benchmark_catalog.py`. The Hugging
Face client reads its token from `HF_TOKEN`.
"""

import argparse
import ast
import asyncio
import csv
import html
import json
import shutil
import subprocess
import tarfile
import tempfile
from collections.abc import Sequence
from pathlib import Path
from urllib.parse import unquote, urlparse

import httpx
from benchmark_documents import document_paths, front_matter, wikitext_to_markdown
from huggingface_hub import HfApi, hf_hub_download
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ragson_sdk.answering.contract import REFUSAL_SENTENCE
from ragson_sdk.authoring.slugs import slugify
from ragson_server.infrastructure.testsets.schemas import TestsetFile, TestsetFileCase
from ragson_server.logging_config import configure_logging, get_logger

logger = get_logger(__name__)

DATASET_REPOSITORY_TYPE = "dataset"
MULTIHOP_REPOSITORY = "yixuantt/MultiHopRAG"
MULTIHOP_CORPUS_FILE = "corpus.json"
MULTIHOP_QUESTIONS_FILE = "MultiHopRAG.json"
FRAMES_REPOSITORY = "google/frames-benchmark"
FRAMES_QUESTIONS_FILE = "test.tsv"
FRAMES_FOLDER = "wikipedia"
FRAMES_REASONING_SEPARATOR = "|"
WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php"
WIKIPEDIA_ARTICLE_PATH = "/wiki/"
WIKIPEDIA_ARTICLE_URL = f"https://en.wikipedia.org{WIKIPEDIA_ARTICLE_PATH}"
WIKIPEDIA_USER_AGENT = "ragson-benchmark-builder/1.0 (https://ragson.dev)"
WIKIPEDIA_PARALLEL_REQUESTS = 1
WIKIPEDIA_RATE_LIMIT_ATTEMPTS = 6
WIKIPEDIA_FIRST_BACKOFF_SECONDS = 5.0
WIKIPEDIA_RATE_LIMITED_STATUSES = frozenset({429, 503})
WIKIPEDIA_CONNECTION_RETRIES = 3
WIKIPEDIA_TIMEOUT_SECONDS = 60.0
PUBLISH_REPOSITORY = "ragson-oficial/benchmarks"
BUNDLE_VERSION_FOLDER = "v1"
ARCHIVE_FILE = "knowledge_base.tar.gz"
BUNDLE_INDEX_FILE = "index.md"
TESTSET_FILE = "testset.json"
FACTS_FILE = "benchmark.json"
OKF_VERSION = "0.3"
CHARACTERS_PER_TOKEN = 4
JSON_INDENT = 2
PUBLISHED_DATE_LENGTH = len("2023-10-05")

MULTIHOP_CATEGORIES = {
    "inference_query": "Inference",
    "comparison_query": "Comparison",
    "temporal_query": "Temporal",
    "null_query": "Null",
}


class MultihopArticle(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    title: str
    source: str
    published_at: str | None = None
    category: str
    url: str
    body: str

    @field_validator("title")
    @classmethod
    def _without_html_entities(cls, title: str) -> str:
        return html.unescape(title)


class MultihopEvidence(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    url: str


class MultihopQuestion(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    query: str
    answer: str
    question_type: str
    evidence_list: tuple[MultihopEvidence, ...] = ()


class FramesQuestion(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    prompt: str = Field(alias="Prompt")
    answer: str = Field(alias="Answer")
    reasoning_types: str
    wiki_links: str


class WikipediaRevision(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    revid: int


class WikipediaPage(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    title: str
    missing: bool = False
    extract: str = ""
    revisions: tuple[WikipediaRevision, ...] = ()


class WikipediaQuery(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    pages: tuple[WikipediaPage, ...] = ()


class WikipediaAnswer(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    query: WikipediaQuery = WikipediaQuery()


class BundleDocument(BaseModel):
    model_config = ConfigDict(frozen=True)

    path: str
    text: str


class BenchmarkFacts(BaseModel):
    model_config = ConfigDict(frozen=True)

    benchmark_id: str
    document_count: int
    case_count: int
    approximate_tokens: int
    download_bytes: int


class BenchmarkBuild(BaseModel):
    model_config = ConfigDict(frozen=True)

    benchmark_id: str
    knowledge_base_id: str
    title: str
    index_text: str
    documents: tuple[BundleDocument, ...]
    testset: TestsetFile


def build_multihop_rag() -> BenchmarkBuild:
    articles = _read_json_list(MULTIHOP_REPOSITORY, MULTIHOP_CORPUS_FILE, MultihopArticle)
    questions = _read_json_list(MULTIHOP_REPOSITORY, MULTIHOP_QUESTIONS_FILE, MultihopQuestion)
    path_by_url = _multihop_paths(articles)
    documents = tuple(
        BundleDocument(path=path_by_url[article.url], text=_multihop_document(article))
        for article in articles
        if path_by_url.get(article.url) is not None
    )
    cases = tuple(
        _multihop_case(position, question, path_by_url)
        for position, question in enumerate(questions, start=1)
    )
    knowledge_base_id = "benchmark_multihop_rag"
    return BenchmarkBuild(
        benchmark_id="multihop_rag",
        knowledge_base_id=knowledge_base_id,
        title="MultiHop-RAG",
        index_text="News articles from September to December 2023, one folder per category.",
        documents=_unique_paths(documents),
        testset=TestsetFile(
            testset_id=knowledge_base_id,
            name="MultiHop-RAG",
            description="The official MultiHop-RAG questions (Tang and Yang, 2024).",
            knowledge_base_ids=(knowledge_base_id,),
            cases=cases,
        ),
    )


def _multihop_paths(articles: Sequence[MultihopArticle]) -> dict[str, str]:
    unique_articles = list({article.url: article for article in articles}.values())
    path_by_url: dict[str, str] = {}
    for category in sorted({article.category for article in unique_articles}):
        in_category = [article for article in unique_articles if article.category == category]
        folder_paths = document_paths(slugify(category), [article.title for article in in_category])
        path_by_url.update(zip((article.url for article in in_category), folder_paths, strict=True))
    return path_by_url


def _multihop_document(article: MultihopArticle) -> str:
    published = (article.published_at or "")[:PUBLISHED_DATE_LENGTH]
    byline = f"Published {published} by {article.source}." if published else article.source
    header = front_matter(
        title=article.title,
        tags=(slugify(article.category), slugify(article.source)),
        source_url=article.url,
        source_title=article.source,
    )
    return f"{header}{byline}\n\n{article.body.strip()}\n"


def _multihop_case(
    position: int, question: MultihopQuestion, path_by_url: dict[str, str]
) -> TestsetFileCase:
    is_unanswerable = question.question_type == "null_query"
    source_paths = dict.fromkeys(
        path_by_url[evidence.url]
        for evidence in question.evidence_list
        if evidence.url in path_by_url
    )
    return TestsetFileCase(
        case_id=f"multihop-{position:04d}",
        question=question.query,
        expected_answer=REFUSAL_SENTENCE if is_unanswerable else question.answer,
        category=MULTIHOP_CATEGORIES.get(question.question_type, question.question_type),
        expected_source_paths=tuple(source_paths),
    )


async def build_frames() -> BenchmarkBuild:
    questions = _read_frames_questions()
    titles_by_question = [_wikipedia_titles(question.wiki_links) for question in questions]
    unique_titles = sorted({title for titles in titles_by_question for title in titles})
    pages = await _fetch_wikipedia_pages(unique_titles)
    found = [(title, page) for title, page in zip(unique_titles, pages, strict=True) if page]
    page_paths = document_paths(FRAMES_FOLDER, [page.title for _title, page in found])
    path_by_title = {
        requested_title: path
        for (requested_title, _page), path in zip(found, page_paths, strict=True)
    }
    documents = _unique_paths(
        [
            BundleDocument(path=path, text=_frames_document(page))
            for (_title, page), path in zip(found, page_paths, strict=True)
        ]
    )
    cases = tuple(
        _frames_case(position, question, titles, path_by_title)
        for position, (question, titles) in enumerate(
            zip(questions, titles_by_question, strict=True), start=1
        )
    )
    knowledge_base_id = "benchmark_frames"
    return BenchmarkBuild(
        benchmark_id="frames",
        knowledge_base_id=knowledge_base_id,
        title="FRAMES",
        index_text="The Wikipedia articles that the FRAMES questions link to, at a fixed revision.",
        documents=documents,
        testset=TestsetFile(
            testset_id=knowledge_base_id,
            name="FRAMES",
            description="The official FRAMES questions (Krishna et al., 2024).",
            knowledge_base_ids=(knowledge_base_id,),
            cases=cases,
        ),
    )


def _read_frames_questions() -> list[FramesQuestion]:
    questions_path = hf_hub_download(
        FRAMES_REPOSITORY, FRAMES_QUESTIONS_FILE, repo_type=DATASET_REPOSITORY_TYPE
    )
    with Path(questions_path).open(encoding="utf-8", newline="") as questions_file:
        return [
            FramesQuestion.model_validate(row)
            for row in csv.DictReader(questions_file, delimiter="\t")
        ]


def _wikipedia_titles(raw_links: str) -> tuple[str, ...]:
    links = ast.literal_eval(raw_links)
    titles = (_wikipedia_title(str(link)) for link in links)
    return tuple(dict.fromkeys(title for title in titles if title))


def _wikipedia_title(link: str) -> str | None:
    path = urlparse(link).path
    if not path.startswith(WIKIPEDIA_ARTICLE_PATH):
        return None
    return unquote(path.removeprefix(WIKIPEDIA_ARTICLE_PATH)).replace("_", " ")


async def _fetch_wikipedia_pages(titles: Sequence[str]) -> list[WikipediaPage | None]:
    slots = asyncio.Semaphore(WIKIPEDIA_PARALLEL_REQUESTS)
    transport = httpx.AsyncHTTPTransport(retries=WIKIPEDIA_CONNECTION_RETRIES)
    async with httpx.AsyncClient(
        transport=transport,
        timeout=WIKIPEDIA_TIMEOUT_SECONDS,
        headers={"User-Agent": WIKIPEDIA_USER_AGENT},
    ) as client:
        return list(
            await asyncio.gather(*(_fetch_wikipedia_page(client, slots, title) for title in titles))
        )


async def _fetch_wikipedia_page(
    client: httpx.AsyncClient, slots: asyncio.Semaphore, title: str
) -> WikipediaPage | None:
    async with slots:
        response = await _get_within_rate_limit(client, title)
    pages = WikipediaAnswer.model_validate(response.json()).query.pages
    page = pages[0] if pages else None
    if page is None or page.missing or not page.extract.strip():
        logger.warning("wikipedia_article_missing", title=title)
        return None
    return page


async def _get_within_rate_limit(client: httpx.AsyncClient, title: str) -> httpx.Response:
    backoff_seconds = WIKIPEDIA_FIRST_BACKOFF_SECONDS
    response = await client.get(WIKIPEDIA_API, params=_article_query(title))
    for _retry in range(WIKIPEDIA_RATE_LIMIT_ATTEMPTS):
        if response.status_code not in WIKIPEDIA_RATE_LIMITED_STATUSES:
            break
        wait_seconds = _retry_after_seconds(response) or backoff_seconds
        logger.warning("wikipedia_rate_limited", title=title, wait_seconds=wait_seconds)
        await asyncio.sleep(wait_seconds)
        backoff_seconds *= 2
        response = await client.get(WIKIPEDIA_API, params=_article_query(title))
    return response.raise_for_status()


def _article_query(title: str) -> dict[str, str]:
    return {
        "action": "query",
        "prop": "extracts|revisions",
        "explaintext": "1",
        "rvprop": "ids",
        "redirects": "1",
        "titles": title,
        "format": "json",
        "formatversion": "2",
    }


def _retry_after_seconds(response: httpx.Response) -> float | None:
    retry_after = response.headers.get("Retry-After", "")
    return float(retry_after) if retry_after.isdigit() else None


def _frames_document(page: WikipediaPage) -> str:
    revision_id = page.revisions[0].revid if page.revisions else None
    header = front_matter(
        title=page.title,
        tags=(FRAMES_FOLDER,),
        source_url=f"{WIKIPEDIA_ARTICLE_URL}{page.title.replace(' ', '_')}",
        source_title="Wikipedia",
        revision_id=revision_id,
    )
    return f"{header}{wikitext_to_markdown(page.extract)}\n"


def _frames_case(
    position: int,
    question: FramesQuestion,
    titles: Sequence[str],
    path_by_title: dict[str, str],
) -> TestsetFileCase:
    first_reasoning_type = question.reasoning_types.split(FRAMES_REASONING_SEPARATOR)[0].strip()
    return TestsetFileCase(
        case_id=f"frames-{position:04d}",
        question=question.prompt,
        expected_answer=question.answer,
        category=first_reasoning_type or None,
        expected_source_paths=tuple(
            path_by_title[title] for title in titles if title in path_by_title
        ),
    )


def _read_json_list[ModelT: BaseModel](
    repository: str, file_name: str, model: type[ModelT]
) -> list[ModelT]:
    file_path = hf_hub_download(repository, file_name, repo_type=DATASET_REPOSITORY_TYPE)
    raw_rows = json.loads(Path(file_path).read_text(encoding="utf-8"))
    return [model.model_validate(raw_row) for raw_row in raw_rows]


def _unique_paths(documents: Sequence[BundleDocument]) -> tuple[BundleDocument, ...]:
    return tuple({document.path: document for document in documents}.values())


def write_benchmark(build: BenchmarkBuild, output_directory: Path) -> BenchmarkFacts:
    benchmark_directory = output_directory / build.benchmark_id / BUNDLE_VERSION_FOLDER
    benchmark_directory.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as staging:
        bundle_root = Path(staging)
        _write_bundle(build, bundle_root)
        subprocess.run(["okf-schema", "validate", "--path", str(bundle_root)], check=True)
        archive_path = benchmark_directory / ARCHIVE_FILE
        _write_archive(bundle_root, archive_path)
    testset_path = benchmark_directory / TESTSET_FILE
    testset_path.write_text(
        build.testset.model_dump_json(indent=JSON_INDENT, exclude_none=True), encoding="utf-8"
    )
    character_count = sum(len(document.text) for document in build.documents)
    facts = BenchmarkFacts(
        benchmark_id=build.benchmark_id,
        document_count=len(build.documents),
        case_count=len(build.testset.cases),
        approximate_tokens=character_count // CHARACTERS_PER_TOKEN,
        download_bytes=archive_path.stat().st_size + testset_path.stat().st_size,
    )
    (benchmark_directory / FACTS_FILE).write_text(
        facts.model_dump_json(indent=JSON_INDENT), encoding="utf-8"
    )
    logger.info("benchmark_written", **facts.model_dump())
    return facts


def _write_bundle(build: BenchmarkBuild, bundle_root: Path) -> None:
    (bundle_root / BUNDLE_INDEX_FILE).write_text(
        f'---\nokf_version: "{OKF_VERSION}"\ntitle: {json.dumps(build.title)}\n---\n\n'
        f"# {build.title}\n\n{build.index_text}\n",
        encoding="utf-8",
    )
    for document in build.documents:
        document_path = bundle_root / document.path
        document_path.parent.mkdir(parents=True, exist_ok=True)
        document_path.write_text(document.text, encoding="utf-8")


def _write_archive(bundle_root: Path, archive_path: Path) -> None:
    with tarfile.open(archive_path, "w:gz") as archive:
        for member_path in sorted(bundle_root.rglob("*")):
            if member_path.is_file():
                archive.add(member_path, arcname=member_path.relative_to(bundle_root).as_posix())


def publish(output_directory: Path) -> str:
    commit = HfApi().upload_folder(
        folder_path=output_directory,
        repo_id=PUBLISH_REPOSITORY,
        repo_type=DATASET_REPOSITORY_TYPE,
        commit_message="Build the benchmark bundles",
    )
    logger.info("benchmarks_published", repository=PUBLISH_REPOSITORY, revision=commit.oid)
    return commit.oid


def _arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build the official benchmark bundles.")
    parser.add_argument("--output-directory", type=Path, default=Path("data/benchmark_bundles"))
    parser.add_argument("--publish", action="store_true")
    return parser.parse_args()


def main() -> None:
    configure_logging("development")
    arguments = _arguments()
    output_directory: Path = arguments.output_directory
    shutil.rmtree(output_directory, ignore_errors=True)
    write_benchmark(build_multihop_rag(), output_directory)
    write_benchmark(asyncio.run(build_frames()), output_directory)
    if arguments.publish:
        publish(output_directory)


if __name__ == "__main__":
    main()
