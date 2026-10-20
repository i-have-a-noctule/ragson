import posixpath
import re
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from rag_sdk.authoring.errors import BundleOutputExistsError
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    ComposedBundle,
    ComposedConcept,
    ComposedIndex,
    ComposedLogEntry,
)

GENERATOR_ACTOR_PREFIX = "process:rag-sdk"
INDEX_FILE_NAME = "index.md"
LOG_FILE_NAME = "log.md"
LOG_TITLE = "Change log"
FRONTMATTER_FENCE = "---"
CONCEPT_STATUS = "stable"
FILE_ENCODING = "utf-8"
UNIX_NEWLINE = "\n"
YAML_UNSAFE_CHARACTERS = re.compile(r"[\x00-\x08\x0a-\x1f\x7f-\x9f]")


def _yaml_scalar(text: str) -> str:
    printable = YAML_UNSAFE_CHARACTERS.sub(" ", text)
    escaped = printable.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _iso_utc(moment: datetime) -> str:
    return moment.astimezone(UTC).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


def _generator_actor(composer: BundleComposerName) -> str:
    return f"{GENERATOR_ACTOR_PREFIX}/{composer.value}"


def _flow_list(items: Sequence[str]) -> str:
    return f"[{', '.join(items)}]"


def concept_file(
    concept: ComposedConcept, *, generated_at: datetime, composer: BundleComposerName
) -> str:
    sources = [
        f"{{id: {source.id}, resource: {_yaml_scalar(source.resource)}, "
        f"title: {_yaml_scalar(source.title)}}}"
        for source in concept.sources
    ]
    frontmatter = [
        FRONTMATTER_FENCE,
        f"type: {concept.concept_type.value}",
        f"title: {_yaml_scalar(concept.title)}",
        f"description: {_yaml_scalar(concept.description)}",
        f"tags: {_flow_list([_yaml_scalar(tag) for tag in concept.tags])}",
        f"status: {CONCEPT_STATUS}",
        f"sources: {_flow_list(sources)}",
        f"generated: {{by: {_generator_actor(composer)}, at: {_iso_utc(generated_at)}}}",
        FRONTMATTER_FENCE,
    ]
    return f"{UNIX_NEWLINE.join(frontmatter)}\n\n{concept.body.rstrip()}\n"


def index_file(index: ComposedIndex, *, okf_version: str | None) -> str:
    frontmatter = (
        f'{FRONTMATTER_FENCE}\nokf_version: "{okf_version}"\n{FRONTMATTER_FENCE}\n\n'
        if okf_version is not None
        else ""
    )
    entries = UNIX_NEWLINE.join(
        f"- [{entry.title}]({entry.link}) - {entry.description}" for entry in index.entries
    )
    return f"{frontmatter}# {index.title}\n\n{index.body_intro}\n\n{entries}\n"


def log_file(log: Sequence[ComposedLogEntry]) -> str:
    sections = [
        f"## {entry.day.isoformat()}\n\n" + UNIX_NEWLINE.join(f"- {line}" for line in entry.lines)
        for entry in log
    ]
    return "\n\n".join([f"# {LOG_TITLE}", *sections]) + "\n"


def _write_text(root: Path, relative_path: str, content: str) -> None:
    destination = root / relative_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(content, encoding=FILE_ENCODING, newline=UNIX_NEWLINE)


def write_okf_bundle(
    bundle: ComposedBundle,
    root: Path,
    *,
    generated_at: datetime,
    composer: BundleComposerName,
) -> tuple[str, ...]:
    if root.exists():
        raise BundleOutputExistsError(root=str(root))
    root.mkdir(parents=True)
    files: dict[str, str] = {
        concept.path: concept_file(concept, generated_at=generated_at, composer=composer)
        for concept in bundle.concepts
    }
    for index in bundle.indexes:
        is_root_index = index.directory == ""
        files[posixpath.join(index.directory, INDEX_FILE_NAME)] = index_file(
            index, okf_version=bundle.okf_version if is_root_index else None
        )
    files[LOG_FILE_NAME] = log_file(bundle.log)
    for relative_path in sorted(files):
        _write_text(root, relative_path, files[relative_path])
    return tuple(sorted(files))
