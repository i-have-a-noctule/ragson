import importlib.util
from pathlib import Path
from types import ModuleType

from ragson_sdk.knowledge.okf_loader import parse_concept

SCRIPTS_DIRECTORY = Path(__file__).resolve().parents[1] / "scripts"


def load_benchmark_documents() -> ModuleType:
    specification = importlib.util.spec_from_file_location(
        "benchmark_documents", SCRIPTS_DIRECTORY / "benchmark_documents.py"
    )
    assert specification is not None and specification.loader is not None
    module = importlib.util.module_from_spec(specification)
    specification.loader.exec_module(module)
    return module


benchmark_documents = load_benchmark_documents()


def test_document_paths_never_take_a_reserved_name_and_number_duplicate_titles():
    paths = benchmark_documents.document_paths("news", ["Index", "Log", "Apple", "Apple", "Apple"])

    assert paths == (
        "news/index-2.md",
        "news/log-2.md",
        "news/apple.md",
        "news/apple-2.md",
        "news/apple-3.md",
    )


def test_front_matter_reads_as_a_concept_with_its_source():
    header = benchmark_documents.front_matter(
        title='Apple unveils "Vision Pro"',
        tags=("technology", "techcrunch"),
        source_url="https://techcrunch.com/vision-pro",
        source_title="TechCrunch",
        revision_id=42,
    )

    concept = parse_concept(f"{header}Body text.\n".encode(), "technology/vision-pro.md")

    assert concept.title == 'Apple unveils "Vision Pro"'
    assert concept.tags == ("technology", "techcrunch")
    assert concept.body == "Body text."
    [source] = concept.sources
    assert (source.resource, source.title) == ("https://techcrunch.com/vision-pro", "TechCrunch")


def test_wikitext_headings_become_markdown_headings():
    markdown = benchmark_documents.wikitext_to_markdown(
        "Intro line.\n== History ==\nOld times.\n=== Early years ===\nFirst steps."
    )

    assert "## History" in markdown
    assert "### Early years" in markdown
    assert markdown.startswith("Intro line.")
