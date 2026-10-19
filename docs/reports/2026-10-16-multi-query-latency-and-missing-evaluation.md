# Multi-query latency spike and missing evaluation scores

Investigation of the latest local runs (job `0eb55ba959ca49c9aea2a9a11b7f9aa0`, 2026-10-16 03:30 UTC,
backend on port 8001) and of the Evaluation tab showing no scores.

## Summary

| Symptom | Cause | Fix |
|---|---|---|
| `multi_query` took 97.8 s, against 7-15 s in earlier runs | One of its five Chroma queries took 73 s. ClickHouse, the Langfuse database, used most of the Docker VM's memory, then stalled and crashed. Chroma runs in the same VM and stalled with it. | Stop ClickHouse's self-telemetry bloat, cap its memory, and give the Docker VM more resources. Optionally make multi-query send one Chroma request instead of five. |
| Evaluation tab shows no scores | The backend the UI talks to (`localhost:8001`, from `rag-frontend/.env`) has been running since 2026-10-15 19:23 without `--reload`, so it predates the evaluation code. Its run JSON has no `evaluation` field. | Restart the backend on 8001. |

The multi-query algorithm itself is not slow. Its LLM calls were normal (variants 1.9 s, answer 1.4 s).
It is the strategy most exposed to a slow vector store because it makes five sequential
embedding-plus-Chroma round-trips per question, where most strategies make one or two.

## 1. Multi-query latency

### Where the time went

Latency breakdown of `multi_query` across the evening, read from `GET /rag/batch/{job_id}` on port 8001:

| Job | Start (UTC) | Total | Query rewriting | Query embedding | Vector search | Answer |
|---|---|---|---|---|---|---|
| `e84617b6` | 01:26 | 8.4 s | 2.4 s | 2.8 s | 0.4 s | 2.9 s |
| `5ef2fd35` | 01:36 | 7.3 s | 2.5 s | 2.2 s | 0.3 s | 2.4 s |
| `ab6ef506` | 01:43 | 10.6 s | 2.2 s | 6.2 s | 0.7 s | 1.5 s |
| `a99e3d80` | 03:06 | 14.8 s | 2.2 s | 7.9 s | 1.6 s | 3.0 s |
| `8d4d00fe` | 03:15 | 28.4 s | 2.4 s | 14.2 s | 9.6 s | 2.0 s |
| `0eb55ba9` | 03:30 | **97.8 s** | 1.9 s | 13.0 s | **81.6 s** | 1.4 s |

The LLM steps stay flat at about 2 s each. Embedding and vector search grow through the night, and in
the last run vector search alone accounts for 83% of the time.

Each multi-query run does five searches (the original question plus four variants, `variant_count=4`,
`include_original_query=true`), one after another. In the latest run:

| Search | Time |
|---|---|
| Original question | 3.9 s |
| Variant 1 | 3.7 s |
| Variant 2 | 4.2 s |
| Variant 3 | **73.3 s** |
| Variant 4 | 9.5 s |

In a healthy run (`a99e3d80`, variants 2-4) the same kind of search takes 116-190 ms. One search taking
73 s is a stall, not a slow algorithm.

The other strategies degraded over the same period, just less visibly:
- `simple`: vector search went from 0.1 s to 4.5 s.
- `knowledge_graph`: graph traversal reached 42.8 s in `8d4d00fe`.

### Why the vector store stalled

All the containers share one Docker VM with **2 CPUs and 3.8 GB of memory**. That includes the RAG
stack, the full Langfuse stack, Neo4j, Chroma, and containers from two other projects (Supabase
`MergeInfoBackend` and `certicat`).

ClickHouse, the Langfuse analytics database, is in a crash loop:

- **40 restarts** (`restart_policy=always`). The latest restarts were at 03:23:49, 03:33:45 and 03:44:33.
- **302,778 failed background merges since 2026-10-08**, all `Code: 241 ... (total) memory limit
  exceeded`. The failing merge is on `system.metric_log`, ClickHouse's own internal telemetry table,
  not on Langfuse data. It retries roughly every second.
- **Its system log tables have grown large:** `system.trace_log` is 6.5 GB (426 M rows) and
  `system.text_log` 706 MB.
- **It believes it may use 3.7 GB** (`max_server_memory_usage`, 90% of the VM). It peaked at about
  3.3 GB during the runs, which leaves almost nothing for Chroma, Neo4j, Postgres, Redis, MinIO and the
  Langfuse web and worker containers.
- **It is using about 156% CPU right now**, out of the VM's 2 CPUs.

### The correlation with the 97.8 s run

| Time (UTC) | Event |
|---|---|
| 03:29:31 | `langfuse-web` restarts (third restart) |
| 03:30:31 | Batch job `0eb55ba9` starts |
| 03:31-03:33 | ClickHouse records **no metrics at all**, so it was stalled or dying (gap in `system.part_log` and `system.asynchronous_metric_log`) |
| ~03:32:20 | Multi-query search 3 starts and hangs |
| 03:33:45 | **ClickHouse restarts** |
| 03:33:46 | Multi-query finishes (search 3 returned right after the restart) |
| 03:34-03:39 | ClickHouse is back to about 100 failed merges per minute |

The 73-second Chroma search ended at the moment ClickHouse died and released its memory. Before that,
the VM had no memory headroom, so Chroma (and Neo4j, which explains the 42.8 s graph traversal earlier)
was starved.

Two smaller contributors:
- **Embedding was also slow:** 13 s for five embeddings with local bge-m3, which normally take a few
  hundred milliseconds each. The host has paged out heavily (6.6 M pageouts since boot), and the 8001
  backend shares host memory with the Docker VM.
- **My own test backend may have added memory pressure.** It ran on port 8000 with bge-m3 plus the
  LettuceDetect model loaded, and may have overlapped the start of this job by a few minutes. Its last
  batch finished at 03:27:24, so it was not sending queries during the stall.

### Recommendations, in order

1. **Stop the ClickHouse telemetry bloat.** This is the root cause.
   - Truncate `system.trace_log`, `system.text_log` and `system.metric_log`.
   - Disable or add TTLs to the system logs Langfuse doesn't need (`trace_log`, `metric_log`,
     `asynchronous_metric_log`, `text_log`) in a ClickHouse config override mounted from `docker-compose.yml`.
2. **Cap ClickHouse memory** to what the VM can actually give it, for example `max_server_memory_usage`
   of about 1.5 GB plus a Docker `mem_limit`, so it fails its own merges instead of starving the
   rest of the stack.
3. **Give the Docker VM more resources** (6-8 GB, 4 CPUs), or stop the other projects' containers
   (`supabase_*_MergeInfoBackend`, `certicat-*`) while benchmarking.
4. **Optional code change: one Chroma request per multi-query run.** Embed all five queries with one
   `embed_documents` call and send them in a single `collection.query(query_embeddings=[...])`. That
   turns five round-trips into one. It makes multi-query less exposed to stalls, but does not fix the
   stalls themselves.
5. **Treat latency numbers from tonight's runs as invalid for comparing strategies.** Re-measure after
   steps 1-3.
6. **Fix the Chroma healthcheck (cosmetic).** It runs `python`, which doesn't exist in the image, so
   `rag-chroma` always shows `unhealthy` even when it is fine.

## 2. Evaluation scores missing in the UI

- The frontend proxies `/api` to `RAG_API_URL=http://localhost:8001` (`rag-frontend/.env`).
- Port 8001 is a backend process started on 2026-10-15 at 19:23 UTC with
  `uvicorn rag_backend.main:app --app-dir src --port 8001`, **without `--reload`**. Its output goes to
  another session's scratchpad log.
- It loaded the code from before the evaluation work. Its `GET /rag/batch/{id}` runs only contain
  `strategy, index_id, status, result, error`; there is no `evaluation` key.
- The UI side is in place. The Evaluation tab now shows "Not scored" for runs from a backend without
  evaluation. Before that guard was added, the missing field threw an error and the tab stayed stuck on
  the Overview content.

**Fix:** restart the backend on port 8001. Batch runs will then come back with `runs[].evaluation`,
and the Evaluation tab will show the answer checks and findings. This was verified end to end against
an updated backend on port 8000 with a separate frontend copy.

## What was not changed

Nothing in this report has been applied to the running stack. The ClickHouse config, Docker
resources, the 8001 backend and the multi-query code are as they were.
