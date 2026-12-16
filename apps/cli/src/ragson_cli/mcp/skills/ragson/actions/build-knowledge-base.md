# Build a knowledge base

Ragson reads uploads only from its inbox folder (`data/inbox`). It keeps every file as uploaded and indexes a parse of it.

1. Call `get_status` and read `inbox_files`. If the documents are not there, ask the user to copy them into the inbox folder, then call `get_status` again.
2. Ask the open decisions with your question tool: which files or folder, the knowledge base name, the organiser and the document parser (both from `get_status(catalog=["index_options"])`). A name the user already gave is a fact: confirm it.
3. Pick a knowledge base id in kebab case (`refund-policies`). Call `get_knowledge_base` (no id) to check that it is free, or to find the knowledge base the documents belong to.
4. Call `upload_documents` with a `source`:
   - `{"kind": "new", "inbox_paths": [...]}` starts a knowledge base. An organiser from `get_status(catalog=["index_options"])` can sort the files into folders.
   - `{"kind": "add", "inbox_paths": [...]}` adds files to an uploaded knowledge base.
   - `{"kind": "okf_bundle", "inbox_folder": "..."}` imports an OKF bundle as it is.
5. Call `get_knowledge_base(knowledge_base_id=...)` until `draft.status` is `ready`. Read a parsed file with `get_knowledge_base(knowledge_base_id=..., file_path=..., from_draft=true)` when a finding needs a look.
6. Give the user `draft.review_url`. When they agree, call `upload_documents` with `action="publish"`. If the draft failed or the user refuses it, call `upload_documents` with `action="discard"`.
7. Give the user the knowledge base URL. A knowledge base needs an index before an experiment can search it: continue with `actions/build-index.md`.
