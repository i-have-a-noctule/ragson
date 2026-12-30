import posixpath
import re
from datetime import UTC, date, datetime
from hashlib import sha256
from pathlib import Path
from typing import Annotated, override

import frontmatter
import yaml
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, TypeAdapter, ValidationError

from ragson_sdk.knowledge.assets import asset_path_of, read_parse
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.errors import InvalidSourceReferenceError
from ragson_sdk.knowledge.schemas import (
    DEFAULT_CONCEPT_STATUS,
    ConceptDoc,
    ConceptLink,
    KnowledgeBaseLoaderName,
    KnowledgeBaseSource,
    KnowledgeBundle,
    SourceRef,
    TrustTier,
)

MARKDOWN_LINK_PATTERN = re.compile(r"\[(?:[^\]\\]|\\.)*\]\(([^)]+)\)")
HEADING_PATTERN = re.compile(r"^#\s+(.+)$", re.MULTILINE)
EXTERNAL_LINK_SCHEMES = ("http://", "https://", "mailto:")
ROOT_INDEX_FILENAME = "index.md"
UNKNOWN_TYPE = "unknown"
RESERVED_FILENAMES = frozenset({ROOT_INDEX_FILENAME, "log.md"})
HUMAN_VERIFIER_PREFIX = "human:"
RESOURCE_FIELD = "resource"

frontmatter_list_adapter = TypeAdapter(list[object])


def _as_entries(raw_value: object) -> list[object]:
    if raw_value is None:
        return []
    if isinstance(raw_value, list):
        return frontmatter_list_adapter.validate_python(raw_value)
    return [raw_value]


def _string_entries(raw_value: object) -> tuple[str, ...]:
    if not raw_value:
        return ()
    return tuple(str(entry) for entry in _as_entries(raw_value))


# Tags reach the search tool schema of every agent, so a bundle cannot grow it without bound.
MAXIMUM_TAGS = 50
MAXIMUM_TAG_CHARACTERS = 100


def _bounded_tags(raw_value: object) -> tuple[str, ...]:
    """The first MAXIMUM_TAGS tags of at most MAXIMUM_TAG_CHARACTERS; longer tags are dropped."""
    tags = [tag for tag in _string_entries(raw_value) if len(tag) <= MAXIMUM_TAG_CHARACTERS]
    return tuple(tags[:MAXIMUM_TAGS])


def _optional_text(raw_value: object) -> str | None:
    return None if raw_value is None else str(raw_value)


def _title_text(raw_value: object) -> str | None:
    if isinstance(raw_value, str) and raw_value.strip():
        return raw_value.strip()
    return None


def bundle_title(bundle_root: Path) -> str | None:
    """The `title` in the front matter of the bundle's root index.md, when it sets one."""
    root_index = bundle_root / ROOT_INDEX_FILENAME
    if not root_index.is_file():
        return None
    try:
        parsed = frontmatter.loads(root_index.read_text(encoding="utf-8"))
    except yaml.YAMLError:
        return None
    return _title_text(parsed.metadata.get("title"))


def _concept_type(raw_value: object) -> str:
    return str(raw_value or UNKNOWN_TYPE)


def _concept_status(raw_value: object) -> str:
    return str(raw_value or DEFAULT_CONCEPT_STATUS)


class VerificationEntry(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    by: Annotated[str, BeforeValidator(str)] = ""


def _verifier_id(verification: object) -> str:
    if not isinstance(verification, dict):
        return ""
    return VerificationEntry.model_validate(verification).by


def _trust_tier(raw_verified: object) -> TrustTier:
    if not raw_verified:
        return "unverified"
    verifier_ids = [_verifier_id(verification) for verification in _as_entries(raw_verified)]
    has_human_verifier = any(
        verifier.startswith(HUMAN_VERIFIER_PREFIX) for verifier in verifier_ids
    )
    return "human-reviewed" if has_human_verifier else "machine-confirmed"


def _source_entries(raw_sources: object) -> list[object]:
    entries = _as_entries(raw_sources)
    if not all(isinstance(entry, dict) for entry in entries):
        raise ValueError("every source reference must be a mapping")
    return entries


def coerce_stale_after(raw_stale_after: object) -> datetime | None:
    if isinstance(raw_stale_after, datetime):
        return raw_stale_after
    if isinstance(raw_stale_after, date):
        return datetime(
            raw_stale_after.year,
            raw_stale_after.month,
            raw_stale_after.day,
            tzinfo=UTC,
        )
    return None


class ConceptFrontmatter(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    concept_type: Annotated[str, BeforeValidator(_concept_type), Field(alias="type")] = UNKNOWN_TYPE
    title: Annotated[str | None, BeforeValidator(_title_text)] = None
    description: Annotated[str | None, BeforeValidator(_optional_text)] = None
    tags: Annotated[tuple[str, ...], BeforeValidator(_bounded_tags)] = ()
    status: Annotated[str, BeforeValidator(_concept_status)] = DEFAULT_CONCEPT_STATUS
    trust_tier: Annotated[TrustTier, BeforeValidator(_trust_tier), Field(alias="verified")] = (
        "unverified"
    )
    stale_after: Annotated[datetime | None, BeforeValidator(coerce_stale_after)] = None
    sources: Annotated[tuple[SourceRef, ...], BeforeValidator(_source_entries)] = ()
    resource: Annotated[str | None, BeforeValidator(_optional_text)] = None


def concept_content_hash(raw_bytes: bytes) -> str:
    return sha256(raw_bytes).hexdigest()


def extract_markdown_links(body: str) -> list[str]:
    targets: list[str] = []
    for match in MARKDOWN_LINK_PATTERN.finditer(body):
        target = match.group(1).split("#")[0].strip()
        is_external = target.startswith(EXTERNAL_LINK_SCHEMES)
        if target.endswith(".md") and not is_external:
            targets.append(target)
    return targets


def resolve_link(target: str, concept_path: str) -> str:
    if target.startswith("/"):
        return posixpath.normpath(target.lstrip("/"))
    return posixpath.normpath(posixpath.join(posixpath.dirname(concept_path), target))


def resolve_concept_links(body: str, concept_path: str) -> list[str]:
    resolved_targets: list[str] = []
    for target in extract_markdown_links(body):
        resolved = resolve_link(target, concept_path)
        if resolved not in resolved_targets:
            resolved_targets.append(resolved)
    return resolved_targets


def title_from(frontmatter_title: str | None, body: str, concept_path: str) -> str:
    if frontmatter_title:
        return frontmatter_title
    first_heading = HEADING_PATTERN.search(body)
    if first_heading:
        return first_heading.group(1).strip()
    return Path(concept_path).stem


def parse_concept(
    raw_bytes: bytes,
    concept_path: str,
    *,
    bundle_root: Path | None = None,
    parse_root: Path | None = None,
) -> ConceptDoc:
    decoded = raw_bytes.decode("utf-8", errors="replace")
    parsed = frontmatter.loads(decoded)
    metadata_body = parsed.content.strip()
    try:
        concept_frontmatter = ConceptFrontmatter.model_validate(parsed.metadata)
    except ValidationError as error:
        raise InvalidSourceReferenceError(concept_path=concept_path) from error
    asset_path = asset_path_of(concept_path, concept_frontmatter.resource, bundle_root)
    if asset_path is None:
        return _concept_doc(
            concept_frontmatter, concept_path, raw_bytes, metadata_body, body=metadata_body
        )
    parse_bytes = read_parse(bundle_root, asset_path, parse_root=parse_root)
    return _concept_doc(
        concept_frontmatter,
        concept_path,
        raw_bytes + parse_bytes,
        metadata_body,
        body=parse_bytes.decode("utf-8", errors="replace").strip(),
        asset_path=asset_path,
    )


def _concept_doc(
    concept_frontmatter: ConceptFrontmatter,
    concept_path: str,
    hashed_bytes: bytes,
    metadata_body: str,
    *,
    body: str,
    asset_path: str | None = None,
) -> ConceptDoc:
    return ConceptDoc(
        path=concept_path,
        concept_type=concept_frontmatter.concept_type,
        title=title_from(concept_frontmatter.title, metadata_body, concept_path),
        description=concept_frontmatter.description,
        tags=concept_frontmatter.tags,
        status=concept_frontmatter.status,
        trust_tier=concept_frontmatter.trust_tier,
        stale_after=concept_frontmatter.stale_after,
        sources=concept_frontmatter.sources,
        # Links come from the metadata body: a parsed user document can link outside the bundle.
        links=tuple(resolve_concept_links(metadata_body, concept_path)),
        asset_path=asset_path,
        summary=metadata_body if asset_path is not None else None,
        body=body,
        content_hash=concept_content_hash(hashed_bytes),
    )


class OKFKnowledgeBaseLoader(KnowledgeBaseLoader):
    name = KnowledgeBaseLoaderName.OKF

    @override
    def _load(self, source: KnowledgeBaseSource) -> KnowledgeBundle:
        concepts: list[ConceptDoc] = []
        okf_version: str | None = None
        for file_path in sorted(_markdown_files(source.root)):
            is_root_index = (
                file_path.name == ROOT_INDEX_FILENAME and file_path.parent == source.root
            )
            if is_root_index:
                okf_version = _root_index_version(file_path)
            if file_path.name in RESERVED_FILENAMES:
                continue
            concepts.append(
                parse_concept(
                    file_path.read_bytes(),
                    file_path.relative_to(source.root).as_posix(),
                    bundle_root=source.root,
                    parse_root=source.parse_root,
                )
            )
        # An uploaded Markdown original is an asset of its metadata file, not a concept.
        asset_paths = {concept.asset_path for concept in concepts}
        concepts = [concept for concept in concepts if concept.path not in asset_paths]
        return KnowledgeBundle(
            knowledge_base_id=source.knowledge_base_id,
            okf_version=okf_version,
            concepts=tuple(concepts),
            links=tuple(
                ConceptLink(source=concept.path, target=target)
                for concept in concepts
                for target in concept.links
            ),
        )


def metadata_paths_by_asset(bundle_root: Path) -> dict[str, str]:
    """Each original that a metadata file names in `resource`, with that metadata file."""
    claimed: dict[str, str] = {}
    for file_path in sorted(_markdown_files(bundle_root)):
        text = file_path.read_text(encoding="utf-8", errors="replace")
        if RESOURCE_FIELD not in text:
            continue
        resource = frontmatter.loads(text).metadata.get(RESOURCE_FIELD)
        concept_path = file_path.relative_to(bundle_root).as_posix()
        asset_path = asset_path_of(
            concept_path, resource if isinstance(resource, str) else None, bundle_root
        )
        if asset_path is not None:
            claimed.setdefault(asset_path, concept_path)
    return claimed


def claimed_asset_paths(bundle_root: Path) -> frozenset[str]:
    """The originals that a metadata file names in `resource`: assets, never concepts."""
    return frozenset(metadata_paths_by_asset(bundle_root))


def count_concept_files(bundle_root: Path) -> int:
    if not bundle_root.is_dir():
        return 0
    asset_paths = claimed_asset_paths(bundle_root)
    return sum(
        1
        for path in _markdown_files(bundle_root)
        if path.name not in RESERVED_FILENAMES
        and path.relative_to(bundle_root).as_posix() not in asset_paths
    )


def _markdown_files(bundle_root: Path) -> list[Path]:
    return [
        path
        for path in bundle_root.rglob("*.md")
        if not any(part.startswith(".") for part in path.relative_to(bundle_root).parts)
    ]


def _root_index_version(index_path: Path) -> str | None:
    parsed = frontmatter.loads(index_path.read_text(encoding="utf-8"))
    okf_version = parsed.metadata.get("okf_version")
    return str(okf_version) if okf_version else None
