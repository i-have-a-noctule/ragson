# Demo knowledge base

| | |
|---|---|
| **What changes** | The repo ships "Demo · Noctule Corp": a built-in knowledge base and a curated testset of about 40 cases with categories. |
| **Who notices** | A new user on first boot. |
| **Files** | 1 new · 8 edited · 1 renamed folder · 5 deleted folders |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The built-in knowledge base shows as `noctule_corp`. Its 27-case testset has no categories. Five test leftovers also show as built-in knowledge bases.

**Proposed.** The Knowledge bases table shows "Demo · Noctule Corp" with "Built in" and "Demo" tags. The testset "Demo · Noctule Corp" has about 40 checked cases in five categories. The test leftovers are gone.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `data/knowledge_bases/noctule_corp/` → `data/knowledge_bases/demo_noctule_corp/` | `EDIT` (git mv) | `~+0 −0` | The folder id gets the `demo_` prefix. |
| `data/knowledge_bases/demo_noctule_corp/index.md` | `EDIT` | `+1 −0` | Frontmatter `title: "Demo · Noctule Corp"`. |
| `evaluation_testsets/noctule_corp.json` → `evaluation_testsets/demo_noctule_corp.json` | `EDIT` (git mv) | `~+260 −60` | New id, name and knowledge base id; categories; about 13 new cases. |
| `docs/noctule-corp-eval-questions.md` | `EDIT` | `~+30 −5` | The answer key follows the new cases and categories. |
| `data/knowledge_bases/{general_example,prueba_dataset_demmo,test_post_huevitos,testing_workflow_ajustado,e2e_progress_check}/` | `DELETE` | `~−354 files` | Committed test leftovers. |
| `apps/server/src/rag_server/application/knowledge_bases/service.py` | `EDIT` | `+6 −1` | A built-in knowledge base reads its name from the `title` of its root `index.md`. |
| `apps/server/src/rag_server/application/knowledge_bases/bundle_title.py` | `NEW` | `~+25` | `bundle_title(root)` reads the frontmatter title. |
| `apps/server/src/rag_server/application/testsets/service.py` | `EDIT` | `~+15` | Boot removes the retired seed testset `noctule_corp`. |
| `apps/web-frontend-ui/src/shared/lib/demo-records.ts` | `NEW` | `~+8` | `isDemoRecord(id)`: an id that starts with `demo_`. |
| `apps/web-frontend-ui/src/features/{knowledge-bases,testsets}/ui/*` | `EDIT` | `~+12` | A "Demo" tag next to "Built in" on both lists and both detail headers. |
| Tests that read `noctule_corp` | `EDIT` | `~+12 −12` | `test_knowledge_base_drafts.py`, `test_evaluation_service.py`, `test_infrastructure.py`, `test_evaluation_metrics.py`. |

## Steps

### Unit 1 — `chore(data): remove the committed test knowledge bases`

- [ ] **1. Delete the five folders.** Run `git rm -r` on each leftover folder.
    - *Done when* `git ls-files data/knowledge_bases` lists only `noctule_corp`.

> [!WARNING]
> Look for testsets that name these ids before the delete. A seed or test fixture that names one of them must change in the same unit.

### Unit 2 — `feat(knowledge-bases): name built-in knowledge bases from their bundle title`

- [ ] **2. Read the bundle title.** `bundle_title` reads `title` from the frontmatter of the root `index.md`. `_knowledge_base_info` uses it when no upload manifest exists.
    - *Done when* a server test reads "Demo · Noctule Corp" for a built-in folder with that title.
- [ ] **3. Add the Demo tag.** `isDemoRecord` drives a "Demo" tag (`Sparkles` icon) on knowledge base and testset rows and headers.
    - *Done when* both lists show the tag for `demo_` ids only.

### Unit 3 — `feat(data): ship the curated demo noctule corp testset`

- [ ] **4. Rename the folder and the testset.** `git mv` both. Set `testset_id`, `name` and `knowledge_base_ids` to the new id. Add the title to `index.md`.
    - *Done when* a fresh boot seeds "Demo · Noctule Corp" and assigns it to `demo_noctule_corp`.
- [ ] **5. Categorize every case.** Give each case one category from the list below.
    - *Done when* every case has a category.
- [ ] **6. Add about 13 cases.** Write new cases until each category has at least 5. Each new case names its `expected_source_paths`.
    - *Done when* the file holds about 40 cases and each source path resolves to a file in the knowledge base.
- [ ] **7. Check every answer.** Read the source documents of each case. Fix any expected answer that the documents do not support.
    - *Done when* the answer key in `docs/noctule-corp-eval-questions.md` matches the JSON case by case.
- [ ] **8. Retire the old seed.** On boot, delete the testset `noctule_corp` when its source is `seed` and its knowledge base is missing. Log `retired_seed_testset_removed`.
    - *Done when* an existing install boots with one Noctule testset, not two.
- [ ] **9. Update the tests that name the old id.**
    - *Done when* `make test` passes.

> [!WARNING]
> Expect one full embed of the demo on the first boot of an existing install. The id is part of every collection name, and bootstrap prunes the old collections.

> [!WARNING]
> Keep the 27 existing `case_id` values. Experiments compare cases by id, and a new id breaks nothing only for new cases.

## Changes

> [!NOTE]
> Snippets are orientative.

### Case categories

| Category | What it tests | Minimum cases |
|---|---|---|
| `Fact lookup` | One fact in one document. | 5 |
| `Multi-hop` | An answer that joins two or more documents. | 8 |
| `Conflicting or outdated` | A newer document overrides an older one (the "Trap" column of the answer key). | 8 |
| `Numbers and policy limits` | Amounts, dates, thresholds and counts. | 8 |
| `Not in the documents` | The correct answer is the refusal sentence. | 5 |

> [!DECISION]
> Use the "Trap" column of the answer key to fill `Conflicting or outdated`. These cases separate the strategies best: simple vector search often returns the outdated document.

### `apps/server/src/rag_server/application/knowledge_bases/service.py`

```diff
--- a/apps/server/src/rag_server/application/knowledge_bases/service.py
+++ b/apps/server/src/rag_server/application/knowledge_bases/service.py
@@ -148,9 +148,14 @@ def _knowledge_base_info(
     manifest = collection.manifest if collection else None
     upload_manifest = read_upload_manifest(upload_paths(knowledge_base_id, settings))
     origin = origin_of(upload_manifest)
     uploaded = upload_manifest if origin is KnowledgeBaseOrigin.UPLOADED else None
+    knowledge_base_root = settings.knowledge_bases_directory / knowledge_base_id
     return KnowledgeBaseInfo(
         id=knowledge_base_id,
-        name=upload_manifest.title if upload_manifest else None,
+        name=(
+            upload_manifest.title
+            if upload_manifest
+            else bundle_title(knowledge_base_root)
+        ),
         description=upload_manifest.description if upload_manifest else None,
         origin=origin,
         ingested=manifest is not None,
-        documents=count_concept_files(settings.knowledge_bases_directory / knowledge_base_id),
+        documents=count_concept_files(knowledge_base_root),
```

### `evaluation_testsets/demo_noctule_corp.json` (head)

```json
{
  "testset_id": "demo_noctule_corp",
  "name": "Demo · Noctule Corp",
  "description": "Curated questions on the Noctule Corp handbook: lookups, multi-hop answers, outdated documents, numbers and questions the documents do not answer.",
  "knowledge_base_ids": ["demo_noctule_corp"],
  "cases": [
    {
      "case_id": "…existing id…",
      "question": "…",
      "expected_answer": "…",
      "category": "Conflicting or outdated",
      "expected_source_paths": ["policies/paid-time-off-policy.md"]
    }
  ]
}
```
