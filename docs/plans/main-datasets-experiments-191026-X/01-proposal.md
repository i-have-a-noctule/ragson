# Datasets Module and Dataset Experiments

> "A RAG benchmark with no expected answers is just a very expensive way to agree with yourself."
> - El Barto

## Overview

**Request**: Create the datasets module. A knowledge base has datasets assigned to it. A dataset holds cases: an input (the question) and the expected output. An experiment runs one dataset over one knowledge base with one or more RAG strategies, so the user can compare the results. Datasets persist in the active app database (SQLite by default, PostgreSQL or MongoDB). Keep the code modular, with clean interfaces, and follow the `codebase-change` conventions.

**Created**: 2026-10-19

## What

1. **Dataset domain (backend).** A dataset is a first-class record: name, description, source (`user` or `seed`), the knowledge bases it is assigned to (many-to-many), and its cases. A case has `question`, `expected_answer`, an optional `category`, and optional `expected_source_paths`.
2. **Persistence on all three backends.** New normalized SQL tables (`datasets`, `dataset_cases`, `dataset_knowledge_bases`) and a Mongo `datasets` collection. A one-time boot migration moves the legacy `evaluation_datasets` rows into them.
3. **Dataset HTTP API.** CRUD for datasets and cases, knowledge-base assignment, and JSON import/export.
4. **Experiments built on datasets.** An experiment is now *one knowledge base + one dataset + N strategies*. The dataset must be assigned to that knowledge base. The old `/evaluations` endpoint goes away, so experiments are the one way to run a dataset.
5. **Web UI.**
   - A Datasets page: list, create, edit cases, assign knowledge bases, import and export.
   - A datasets panel in the Knowledge bases view.
   - A new Experiments page: create, live progress, results, compare.
   - The current one-question "Experiments" page becomes **Playground**.

## Why

- Datasets exist today only as read-only JSON seed files. The user cannot create, edit or assign them.
- Seed files overwrite user edits on every boot.
- The experiments backend exists, but no UI uses it. It also accepts any list of knowledge bases, with no link to the dataset's assignments.
- A database switch loses experiments, because `copy_app_data` skips them.
- The web calls the single-question page "Experiments". The project rule says "experiment" never means a single run.

## Impact

| Area | Change |
|---|---|
| `rag_sdk` | Remove the unused `EvaluationDataset`. `EvaluationCase` stays the evaluation input. |
| `rag_server.infrastructure.app_database` | New `DatasetStore` port and SQL/Mongo adapters, new tables, boot migrations. `ExperimentSummary` gets two new fields. |
| `rag_server.application` | New `datasets/` domain (`DatasetService`, seeding, case selection). The experiment flow moves to datasets. `/evaluations` code is removed. |
| `rag_server.api` | New `/datasets` router. `/experiments` takes `knowledge_base_id`. `/evaluations` is removed. |
| `apps/web` | New Datasets and Experiments sections, a KB datasets panel, and the Playground rename. |
| Data | One-time migration of `evaluation_datasets` and two new nullable columns on `experiments`. Back up the app database first. |

## Flow

```mermaid
flowchart LR
    subgraph Web
        DS[Datasets page] -->|CRUD, import/export| API
        KB[Knowledge bases view] -->|assign datasets| API
        EX[Experiments page] -->|POST /experiments| API
    end
    API[/datasets + /experiments/] --> SVC[DatasetService]
    API --> JOB[submit_experiment_job]
    JOB -->|select cases assigned to KB| SVC
    JOB -->|N strategies x cases| RUN[run_batch_job + AnswerEvaluator]
    SVC --> STORE[(DatasetStore)]
    JOB --> ESTORE[(ExperimentStore)]
    STORE --- DB{{Active app database:<br/>SQLite / Postgres / MongoDB}}
    ESTORE --- DB
```
