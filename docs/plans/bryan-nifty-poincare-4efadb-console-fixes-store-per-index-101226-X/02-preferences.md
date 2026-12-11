# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

The branch `bryan/nifty-poincare-4efadb` already matched `origin/develop` (0 ahead, 0 behind) on 10 December 2026.

## 💬 Q&A and Rationale

### 🏷️ Storage error without a cause
**Q:** The sidebar counts every connection (4/5). The Storage screen shows only the active store of each kind. The failing connection is a standby vector store. How do we fix it?
**A:** Show standby problems.
**Decision:** Keep the 4/5 count. The Storage screen lists each failing standby connection under its kind, with the cause and the fix. The "N other connections" text becomes a link to the store chooser. The server also stores the cause when a test fails before its checks run.
**Rejected:** Count only active stores, because a broken standby connection then fails silently when the user selects it.

### 🏷️ Index count mismatch
**Q:** New experiment counts the ready indexes of every embedding model. The details screen shows only the indexes of the Embedding role default. Which view is correct?
**A:** Every model everywhere.
**Decision:** The details screen, the Knowledge bases table and the figure strip list the indexes of every embedding model. The Embedding column shows the model. A "current model" tag marks the Embedding role default. The server sets the marker.
**Rejected:** Default model everywhere, because experiments use indexes of other models on purpose.

### 🏷️ Retry scope
**Q:** Every model call already retries 3 times (env only). What should "configure retry" add?
**A:** Per-experiment attempts, and an app-wide default in the UI.
**Decision:** New experiment gets "Attempts per model call" in its Advanced section (1 means no retry). The Models screen gets a "Model calls" section that saves the app default in the app database. `PROVIDER_MAX_ATTEMPTS` becomes the start value.
**Rejected:** Case-level retry and testset generation changes, not selected.

### 🏷️ Rate-limit wait
**Q:** Is the current wait (Retry-After up to 30 s, else backoff up to 8 s) enough?
**A:** Longer backoff for 429, up to 30 s.
**Decision:** A rate limit without Retry-After waits 2, 4, 8, 16, 30 s plus jitter. Other transient errors keep 1, 2, 4, 8 s. The Retry-After cap stays 30 s.
**Rejected:** A configurable maximum wait, because one more setting adds little.

### 🏷️ Index store identity
**Q:** How should an index know its vector store?
**A:** Store in the identity.
**Decision:** An index is (knowledge base, embedding model, index id, vector store connection). Listing reads every vector store connection. The lexical collection name gets a suffix from the store connection, so two stores never share one BM25 collection.
**Rejected:** A suffix inside `index_id` (hides the store in a string), and an index table (large migration).

### 🏷️ Meaning of the active vector store
**Q:** What does the "active vector store" mean with a store per index?
**A:** Default for new indexes.
**Decision:** It is the store preselected in the index builder and used by bootstrap and `/rag/execute`. A change no longer re-indexes every knowledge base.
**Rejected:** Keep the re-index on switch, because it deletes the reason to have several stores.

### 🏷️ Discovery of the feature
**Q:** Where does the user learn that a second vector store is possible?
**A:** The index builder store picker.
**Decision:** Step 3 of the index builder gets a "Vector store" Select. With one store connected, a notice says how to add another, with Add connection and Copy prompt.
**Rejected:** The Storage screen notice and the contender picker hint, not selected.

### 🏷️ Copied prompt
**Q:** What does the copied prompt tell the coding agent?
**A:** Ask, compose, connect.
**Decision:** The agent asks which store (Chroma, Weaviate or pgvector), enables its docker compose profile, sets the `.env` variables, starts the service and checks it. The env connection then shows in Storage after a restart of the server.
**Rejected:** Create the connection through the API, because env connections appear by themselves.

### 🏷️ Demo content
**Q:** What should the demo be?
**A:** Curate Noctule Corp.
**Decision:** Reuse the 267-document corpus. Add a category to each case. Check every answer against the documents.
**Rejected:** A new corpus, because the current one is already hand-checked.

### 🏷️ Demo delivery
**Q:** How does the demo reach the user?
**A:** Built in at boot.
**Decision:** The demo stays a built-in folder and a seed testset. Bootstrap embeds its default index at startup, as today.
**Rejected:** An Install demo button, not selected.

### 🏷️ Test leftovers
**Q:** What do we do with the five committed test knowledge bases?
**A:** Delete them.
**Decision:** Remove `general_example`, `prueba_dataset_demmo`, `test_post_huevitos`, `testing_workflow_ajustado` and `e2e_progress_check` from git.

### 🏷️ Home of the app retry default
**Q:** Where is the app-wide attempts default editable?
**A:** A Models screen section.
**Decision:** A "Model calls" section at the end of the Default models tab, with a `NumberSetting`.

### 🏷️ Demo name
**Q:** How do we name the built-in demo?
**A:** Rename the folder and add a Demo tag.
**Decision:** The folder becomes `demo_noctule_corp`. The testset becomes `demo_noctule_corp`, named "Demo · Noctule Corp". A `demo_` id shows a "Demo" tag. A built-in knowledge base reads its display name from the `title` of its root `index.md`.
**Rejected:** Keep the id, because the prefix must be visible in ids too.

### 🏷️ Demo size
**Q:** How large is the curated testset?
**A:** About 40 cases.
**Decision:** Keep the 27 checked cases. Add about 13, so each of five categories has at least 5 cases.

### 🏷️ Contender display
**Q:** What does a contender show with a store per index?
**A:** Store in the picker and in Setup.
**Decision:** The index picker lists `index · embedding model · store`. The contender name adds the store when two contenders differ only by store. Setup gets a "Vector store" row in the Index group.

### 🏷️ Decisions taken by the agent
- One index build at a time per (knowledge base, embedding model, index id), across all stores. The `pending_index_builds` key and the batch checkpoints do not change.
- "Make default" works only for an index in the default vector store with the current embedding model.
- An unreachable vector store gives no index rows. The details screen shows a notice that names it.
- `CopyPromptButton` and `useCopyText` move to `shared/ui` on their second use.
