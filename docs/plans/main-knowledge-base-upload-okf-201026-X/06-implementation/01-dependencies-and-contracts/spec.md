# Dependencies & Contracts Implementation

## Overview

Adds the vendor dependencies behind optional rag-sdk extras, the multipart dependency for the server, the import-linter contracts for the two new families, the `reference` OKF type, and the upload settings.

## Files to Modify/Create

- `packages/rag-sdk/pyproject.toml` — edit only through the uv CLI. Adds the extras `anydoc`, `html`, `topic-clustering` and `okf-validation`, extends `all`, and adds `markdown-it-py` to the base deps.
- `apps/server/pyproject.toml` — gets `python-multipart` through the uv CLI.
- `pyproject.toml` (root) — removes `okf-schema` from `[dependency-groups].dev` (`uv remove --dev okf-schema`). The server now gets it through `rag-sdk[all]`. `okflint` stays in dev.
- `.importlinter` — new families and new vendor modules.
- `okf-base.yaml` — add the `reference` type under `profile.types`.
- `apps/server/src/rag_server/config.py` — five new `Settings` fields.
- `.env.example` — the matching commented entries (keep the file's Spanish comment style).

## Implementation Guidelines

Commands (run from the repo root):

```bash
uv add --package rag-sdk --optional anydoc "firecrawl-anydoc==0.2.4"
uv add --package rag-sdk --optional html "markdownify>=1.2"
uv add --package rag-sdk --optional topic-clustering "scikit-learn>=1.9.1,<2" "numpy>=2.4"
uv add --package rag-sdk --optional okf-validation "okf-schema>=0.12.0,<0.13"
uv add --package rag-sdk "markdown-it-py>=4.0"
uv add --package rag-server "python-multipart>=0.0.20"
uv remove --dev okf-schema
```

The `all` extra has no CLI command, so it is the one hand edit. AGENTS.md step 4 sanctions it.

```toml
all = [
    "rag-sdk[chroma,qdrant,pgvector,pinecone,weaviate,neo4j,litellm,local-models,lettucedetect,langfuse,anydoc,html,topic-clustering,okf-validation]",
]
```

`.importlinter`:
- `ports-before-integrations.source_modules` += `rag_sdk.conversion`, `rag_sdk.authoring`
- `vendor-sdks-confined.source_modules` += `rag_sdk.conversion`, `rag_sdk.authoring`
- `vendor-sdks-confined.forbidden_modules` += `anydoc`, `markdownify`, `bs4`, `sklearn`, `numpy`, `okf_schema`

`markdown_it` is deliberately **not** forbidden. It is a base dependency used by `S/conversion/markdown_blocks.py`, the same way `frontmatter` is used by `S/knowledge/okf_loader.py`.

`okf-base.yaml` (orientative):

```yaml
profile:
  types:
    concept: { … unchanged … }
    guide:   { … unchanged … }
    reference:
      required: [type, title]
      optional: [description, tags, status, sources, generated]
      status_values: [draft, stable, deprecated]
```

`Settings` (add after `knowledge_bases_directory`):

```python
knowledge_base_uploads_directory: Path = Path("./data/knowledge_base_uploads")
upload_max_file_bytes: int = Field(default=25 * 1024 * 1024, gt=0)
upload_max_files: int = Field(default=50, ge=1)
upload_max_total_bytes: int = Field(default=200 * 1024 * 1024, gt=0)
default_bundle_composer: BundleComposerName = BundleComposerName.HYBRID_TOPIC
```

`config.py` may import `rag_sdk.authoring.schemas`, because it already imports `ChunkerName` from the SDK.

## Dependencies

None. This module comes first.

## Integration Notes

- Every later module assumes these extras are installed (the server depends on `rag-sdk[all]`).
- `okf_check.py` keeps working: `okf-schema` stays on PATH, since the console script is installed with the package.
- The new `reference` type must match `ConceptType.REFERENCE` in `S/authoring/schemas.py`, because the per-draft okflint manifest is generated from the same type set.
