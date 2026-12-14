---
name: build-knowledge-base
description: Turn documents in the Ragson inbox folder into a published knowledge base with a ready index. Use when the user wants to compare RAG configurations on documents that Ragson does not hold yet, or wants another index of a knowledge base.
---

# Build a knowledge base

Ragson reads uploads only from its inbox folder (`data/inbox`). It keeps every file as uploaded and indexes a parse of it.

1. Call `get_status` and read `inbox_files`. If the documents are not there, ask the user to copy them into the inbox folder, then call `get_status` again.
2. Pick a knowledge base id in kebab case (`refund-policies`). Call `get_knowledge_base` (no id) to check that it is free, or to find the knowledge base the documents belong to.
3. Call `upload_documents` with a `source`:
   - `{"kind": "new", "inbox_paths": [...]}` starts a knowledge base. An organiser from `get_status(catalog=["index_options"])` can sort the files into folders.
   - `{"kind": "add", "inbox_paths": [...]}` adds files to an uploaded knowledge base.
   - `{"kind": "okf_bundle", "inbox_folder": "..."}` imports an OKF bundle as it is.
4. Call `get_knowledge_base(knowledge_base_id=...)` until `draft.status` is `ready`. Read a parsed file with `get_knowledge_base(knowledge_base_id=..., file_path=..., from_draft=true)` when a finding needs a look.
5. Give the user `draft.review_url`. When they agree, call `upload_documents` with `action="publish"`. If the draft failed or the user refuses it, call `upload_documents` with `action="discard"`.
6. Choose the chunking: read the chunkers with `get_status(catalog=["index_options"])`, then show the user a few chunks with `preview_chunking`.
7. Call `build_index`. If it returned a job that is not finished, read it with `get_knowledge_base(knowledge_base_id=...)` until the status of its index is `ready`.
8. Give the user the knowledge base URL. The index is ready for a contender of `create_experiment`: copy its `index_id` and `vector_store_connection_id`.

Build one index per chunking you want to compare. Delete an index you no longer need with `delete` (kind `indexes`) after the user confirms, using its `delete_id`.
