# SDK Authoring Family Implementation

## Overview

`rag_sdk.authoring` turns converted documents into an OKF 0.2 bundle and validates it. The family defines three ports:

- `BundleComposer`: the strategy pattern
- `TopicClusterer`: implemented in module 04
- `BundleValidator`: implemented in module 05, plus the okflint CLI validator here

It provides the first composer, `HybridTopicComposer`, and the deterministic writer `OKFBundleWriter`.

## Files to Modify/Create

- `S/authoring/__init__.py` (new, empty)
- `S/authoring/schemas.py` (new): every DTO and enum from `03-design.md` § `S/authoring/schemas.py`, plus `GENERATOR_ACTOR_PREFIX = "process:rag-sdk"`.
- `S/authoring/errors.py` (new):
  - `AuthoringError(RagSdkError)`
  - `NoConvertibleDocumentsError` (kw-only `knowledge_base_id`)
  - `CompositionTooLargeError` (kw-only `units`, `limit`)
  - `BundleValidationFailedError` (kw-only `findings: tuple[ValidationFinding, ...]`)
- `S/authoring/base.py` (new): the `BundleComposer(Component)` ABC.
- `S/authoring/clustering.py` (new): the `TopicClusterer(Component)` ABC plus the `TopicClustererName`, `TopicDocument`, `TopicClusteringRequest` and `TopicClusteringResult` DTOs (they could live in schemas.py; keep them here only if the file stays small, otherwise move them to schemas.py).
- `S/authoring/validation.py` (new): the `BundleValidator(Component)` ABC.
- `S/authoring/segmentation.py` (new): `KnowledgeUnit` (FrozenModel) and `segment_document(result: ConversionResult, config: HybridTopicComposerConfig) -> tuple[KnowledgeUnit, ...]`.
- `S/authoring/concept_typing.py` (new): `concept_type_of(unit: KnowledgeUnit) -> ConceptType`.
- `S/authoring/slugs.py` (new): `slugify(text: str, *, max_length: int = 60) -> str` and `unique_slugs(names: Sequence[str]) -> tuple[str, ...]`.
- `S/authoring/descriptions.py` (new): `describe_unit(unit) -> str` and `describe_folder(terms: Sequence[str]) -> str`.
- `S/authoring/composers/__init__.py` and `composers/hybrid_topic.py` (new): `HybridTopicComposer`.
- `S/authoring/okf_writer.py` (new): `OKFBundleWriter.write(bundle: ComposedBundle, root: Path, *, generated_at: datetime, composer: BundleComposerName) -> tuple[str, ...]`, which returns the written relative paths.
- `S/authoring/okflint_manifest.py` (new): `okflint_manifest_yaml(bundle_directory_name: str) -> str`.
- `S/authoring/validators/__init__.py` and `validators/okflint_cli.py` (new): `OKFLintBundleValidator`.
- `S/testing/authoring.py` (new): `FakeTopicClusterer` (labels by first title word) and `FakeBundleValidator(findings)`.

## Implementation Guidelines

### Ports

```python
class BundleComposer(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[BundleComposerName]

    @final
    def compose(self, request: CompositionRequest) -> CompositionResult:
        convertible = tuple(d for d in request.documents if d.status is ConversionStatus.CONVERTED)
        if not convertible:
            raise NoConvertibleDocumentsError(knowledge_base_id=request.knowledge_base_id)
        canonical = request.model_copy(update={"documents": tuple(sorted(
            request.documents, key=lambda d: (d.document.file_name, d.document.sha256)))})
        with self._tracing.span(SpanRequest(name=self.span_name("compose"), metadata={...})) as observation:
            result = self._compose(canonical)
            observation.update(ObservationUpdate(metadata={"concepts": len(result.bundle.concepts),
                                                          "layout": result.layout}))
            return result

    @abstractmethod
    def _compose(self, request: CompositionRequest) -> CompositionResult: ...
```

`TopicClusterer.cluster(request) -> TopicClusteringResult` is `@final`. The base checks that `len(labels) == len(documents)` and that every similarity is in [0, 1]. `BundleValidator.validate(request) -> BundleValidationResult` is `@final`, with the span `authoring.validate`.

### Segmentation (`segmentation.py`)

```python
class KnowledgeUnit(FrozenModel):
    key: str                      # f"{sha256[:12]}:{ordinal:04d}"
    document: SourceDocument
    document_title: str           # ConversionResult.title or file stem humanized
    heading_path: tuple[str, ...] # e.g. ("Employee handbook", "Leave", "Annual leave")
    title: str
    blocks: tuple[DocumentBlock, ...]
    characters: int
```

Algorithm, all deterministic:
1. Build a heading tree from the blocks. A node is a heading plus its direct blocks plus its children. Blocks before the first heading go into a root node titled `document_title`.
2. `emit(node)`:
   - If `node.characters ≤ max_unit_characters`, emit one unit with the node's whole subtree. Sub-headings are kept and demoted so the top heading is `##`.
   - Otherwise, if the node's own direct blocks are non-empty, emit them as a unit titled with the node heading, then recurse into the children.
   - A leaf that is still too large is split at block boundaries into parts. A `table` block with more than `max_table_rows_per_unit` rows is split into row ranges that repeat `TableData.header`, re-rendered as GFM. Parts are titled `"<title> (part n)"`.
3. Merge pass: a unit below `min_unit_characters` is merged into the previous unit with the same parent heading path, or the next one if it is first. Never merge across documents.
4. Title qualification: if a unit title (case-folded) is in `GENERIC_TITLES = {"introduction","overview","summary","conclusion","background","notes","general","introducción","resumen","conclusión"}`, or it appears in more than one document, the title becomes `f"{document_title}: {title}"`.
5. Spreadsheets come out of anydoc as one heading per sheet followed by a table, so they fall through the same algorithm: one unit per sheet, or row ranges when large. There is no special case.

### Concept typing (`concept_typing.py`)

- `REFERENCE` if table characters ÷ unit characters ≥ 0.5.
- `GUIDE` if there is an ordered list with ≥ 3 items, or ≥ 3 list items that start with a verb from `IMPERATIVE_VERBS` (a frozenset of English and Spanish verbs: install, open, click, run, select, configure, create, go, enter, abre, haz, selecciona, configura, ejecuta, instala, ingresa, …), or the title starts with "how to" / "cómo".
- Otherwise `CONCEPT`.

### Hybrid topic composer (`composers/hybrid_topic.py`)

```python
class HybridTopicComposer(BundleComposer):
    name = BundleComposerName.HYBRID_TOPIC
    def __init__(self, *, clusterer: TopicClusterer, config: HybridTopicComposerConfig = HybridTopicComposerConfig(), tracing=None): ...
```

`_compose` steps:
1. Run `units = segment_document` over every converted document, in canonical order. If `len(units) > MAX_UNITS (5000)`, raise `CompositionTooLargeError`.
2. Cluster with `clusterer.cluster(TopicClusteringRequest(documents=[TopicDocument(key, title, text)], distance_threshold=config.cluster_distance_threshold, top_terms=max(config.folder_name_terms, config.tags_per_concept)))`.
3. **Duplicate merge:** for pairs with `similarities[i][j] ≥ duplicate_similarity` from **different** documents, keep the longer unit (ties go to the smaller key), union the sources, and drop the other. Count the merges.
4. **Layout decision:**
   - `heading_tree` if `len(units) < min_units_for_clustering`, or `silhouette is None`, or `silhouette < min_silhouette`, or the cluster count is 1.
   - Otherwise `topic_clusters`.
5. **Topic layout:**
   - Each cluster is a folder named `slugify("-".join(cluster_terms[c][:folder_name_terms]))`.
   - Singletons are attached to the cluster of their most similar unit when that similarity is ≥ `min_related_similarity`. Otherwise they are collected into a folder named from their own terms; if several singletons remain, they share one folder named after the top terms of their union. That last step needs one extra clusterer call with a huge `distance_threshold` (it returns k=1 and its terms).
   - A cluster with more than `max_concepts_per_folder` units is re-clustered (another `cluster` call on its subset, with the threshold × 0.8) into subfolders until `max_folder_depth` is reached.
6. **Heading-tree layout:**
   - The folder is `slugify(heading_path[1])`, i.e. the unit's top-level section under the document title. Units with no level-2 heading go to the bundle root.
   - When there are several documents, the units of each document go under `slugify(document_title)` and then that structure. This happens only on the fallback path.
7. **Concepts:**
   - `path = f"{folder}/{slug}.md"`, where `slug` comes from `unique_slugs` of the unit titles within the folder.
   - `tags = document_terms[i][:tags_per_concept]`.
   - `description = describe_unit(unit)`.
   - `sources` are built from the canonical document order: `src-1…n` per bundle, with `resource = f"upload://{knowledge_base_id}/{file_name}"`.
8. **Body:**
   - `# {title}`, then the unit blocks' Markdown joined with a blank line.
   - Then `_Source: {file title} › {" › ".join(heading_path[1:])}_[^src-k]`, with a footnote line `[^src-k]: {file_name}` for each source. Footnotes match `sources[].id`, which avoids okf-schema W12.
   - Then `## Related` with up to `related_links_per_concept` links to the most similar other concepts (similarity ≥ `min_related_similarity`; ties go to the smaller path). Each link is relative, computed with `posixpath.relpath`, as `- [Title](../folder/x.md)`. These become graph edges through `resolve_concept_links`.
9. **Indexes:**
   - The root `index.md` has the title, an intro sentence (`"Knowledge base generated from N documents."`) and one entry per top folder.
   - Each folder `index.md` has one entry per concept and subfolder: `* [Title](link) - description`.
   - Folder titles are the title-cased cluster terms. Folder descriptions are `describe_folder(terms)`, i.e. `"Concepts about a, b and c."`.
10. **Log:** `previous_log` plus a new entry for `generated_at.date()`, newest first. Its lines:
    - `"Generated by hybrid_topic from N documents (layout: topic_clusters)."`
    - one line per skipped or failed file, using the `LIMITATION_MESSAGES` text or the error

`describe_unit`: take the first `paragraph` block's text with the Markdown stripped (a regex for links, emphasis and code). Use the first sentence (split on `(?<=[.!?])\s`), truncated to 200 characters at a word boundary. Fallback: `f"Section {title!r} of {document_title}."`.

### Writer (`okf_writer.py`)

The writer produces deterministic bytes. Frontmatter is hand-serialised, not `yaml.dump`, so key order and flow style are fixed:

```python
def concept_file(concept, *, generated_at, composer) -> str:
    lines = ["---",
             f"type: {concept.concept_type.value}",
             f"title: {_yaml_scalar(concept.title)}",
             f"description: {_yaml_scalar(concept.description)}",
             f"tags: [{', '.join(_yaml_scalar(t) for t in concept.tags)}]",
             "status: stable",
             "sources: [" + ", ".join(
                 f"{{id: {s.id}, resource: {_yaml_scalar(s.resource)}, title: {_yaml_scalar(s.title)}}}"
                 for s in concept.sources) + "]",
             f"generated: {{by: {GENERATOR_ACTOR_PREFIX}/{composer.value}, at: {_iso_z(generated_at)}}}",
             "---", "", concept.body.rstrip() + "\n"]
    return "\n".join(lines)
```

- `_yaml_scalar` always double-quotes and escapes `\` and `"`. That makes it safe for colons, `#`, and leading `-` or `[`.
- `_iso_z` gives `YYYY-MM-DDTHH:MM:SSZ`, in UTC with the microseconds dropped.
- Never emit `stale_after` or `verified`.
- The `generated.by` actor is `process:rag-sdk/hybrid_topic`. Confirm during implementation that okf-schema W10 / okflint S206 accept `process:<id>` with a `/` in the id; if not, use `process:rag-sdk-hybrid-topic`.
- The root `index.md` has frontmatter of `okf_version: "0.2"` only. Non-root `index.md` files have no frontmatter (okf-schema E3).
- `log.md` sits at the root only, as `# Change log`, then `## YYYY-MM-DD` sections newest first, each followed by `- line` items.
- Write with `newline="\n"` and UTF-8, creating directories with `mkdir(parents=True)`. The writer requires `root` not to exist yet, so it never merges into stale output.

### okflint manifest (`okflint_manifest.py`)

This returns the YAML text of `okf-base.yaml`, but with `roots: [{path: <bundle_directory_name>}]` and the type set built from `ConceptType`: `concept`, `guide` and `reference`, each with required `[type, title]` and optional `[description, tags, status, sources, generated]`. The server writes it next to the staged bundle (`draft/okflint-manifest.yaml`, roots `bundle`).

### okflint CLI validator (`validators/okflint_cli.py`)

```python
class OKFLintBundleValidator(BundleValidator):
    name = BundleValidatorName.OKFLINT
    def __init__(self, *, executable: Path, timeout_seconds: float = 120, tracing=None): ...
    @override
    def _validate(self, request):
        completed = subprocess.run(
            [str(self._executable), "validate", "--manifest", str(request.manifest_path), "--json"],
            cwd=request.manifest_path.parent, capture_output=True, text=True,
            timeout=self._timeout_seconds, check=False)
        diagnostics = json.loads(completed.stdout or "[]")   # parse defensively at this boundary
        return BundleValidationResult(validator=self.name, findings=tuple(_finding_of(d) for d in diagnostics))
```

Diagnostic fields are `code`, `severity`, `file` and `message`. Map `severity == "error"` to ERROR and everything else to WARNING. Timeouts and invalid JSON raise `AuthoringError` with a readable message. Verify the exact JSON shape (a top-level list or `{diagnostics: […]}`) against okflint 0.5.0 during implementation.

## Dependencies

- Module 02 (`ConversionResult`, `DocumentBlock`, `TableData`, `SourceDocument`, `LIMITATION_MESSAGES`).
- `python-frontmatter` is not used here. `posixpath`, `re`, `json` and `subprocess` come from the stdlib.

## Integration Notes

- The server calls `composer.compose(...)`, `OKFBundleWriter().write(result.bundle, draft/bundle, generated_at=…, composer=…)` and then each validator, all inside one `asyncio.to_thread`.
- `ComposedBundle.log` is persisted into `UploadManifest.log`, so the next regeneration passes it back as `previous_log`.
- The generated concepts must load through `OKFKnowledgeBaseLoader`. `type` maps to `concept_type`, `sources` to `SourceRef` (and from there to `ConceptAttributes.source_ids`), and the relative `.md` links to `ConceptLink`.
