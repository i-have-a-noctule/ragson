import posixpath
from datetime import datetime
from pathlib import Path

from rag_sdk.authoring.asset_writer import (
    FRONTMATTER_FENCE,
    INDEX_FILE_NAME,
    LOG_FILE_NAME,
    UNIX_NEWLINE,
    flow_list,
    generator_actor,
    iso_utc,
    log_file,
    write_text_file,
    yaml_scalar,
)
from rag_sdk.authoring.errors import BundleOutputExistsError
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    ComposedBundle,
    ComposedConcept,
    ComposedIndex,
)

CONCEPT_STATUS = "stable"


def concept_file(
    concept: ComposedConcept, *, generated_at: datetime, composer: BundleComposerName
) -> str:
    sources = [
        f"{{id: {source.id}, resource: {yaml_scalar(source.resource)}, "
        f"title: {yaml_scalar(source.title)}}}"
        for source in concept.sources
    ]
    frontmatter = [
        FRONTMATTER_FENCE,
        f"type: {concept.concept_type.value}",
        f"title: {yaml_scalar(concept.title)}",
        f"description: {yaml_scalar(concept.description)}",
        f"tags: {flow_list([yaml_scalar(tag) for tag in concept.tags])}",
        f"status: {CONCEPT_STATUS}",
        f"sources: {flow_list(sources)}",
        f"generated: {{by: {generator_actor(composer)}, at: {iso_utc(generated_at)}}}",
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
        write_text_file(root, relative_path, files[relative_path])
    return tuple(sorted(files))
