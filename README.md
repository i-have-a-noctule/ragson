<p align="center">
  <img src=".github/assets/banner.webp" alt="Ragson: compare RAG pipelines on your documents. Two contenders, Agentic at 78% and Hybrid BM25 + rerank at 81%." width="100%">
</p>

<p align="center">
  <a href="https://github.com/i-have-a-noctule/ragson/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/i-have-a-noctule/ragson/ci.yml?branch=develop&style=flat-square&label=CI&color=b6abff" alt="CI"></a>
  <a href="https://github.com/i-have-a-noctule/ragson/releases"><img src="https://img.shields.io/github/v/release/i-have-a-noctule/ragson?style=flat-square&color=b6abff" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-b6abff?style=flat-square" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/runs%20with-Docker-b6abff?style=flat-square" alt="Runs with Docker">
  <img src="https://img.shields.io/badge/MCP-ready-b6abff?style=flat-square" alt="MCP ready">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#what-you-can-compare">What you can compare</a> ·
  <a href="#use-it-from-a-coding-agent">MCP</a> ·
  <a href="#contributing">Contributing</a>
</p>

English · [Español](README.es.md)

---

**Ragson tells you which RAG pipeline works best on your own documents, and why.**

You give it your documents and a set of test questions. You choose two or more pipelines (we call them *contenders*). Ragson runs every contender on the same questions, scores every answer with the same judge, and gives you one verdict:

- **Which contender answers best**, and by how much over your baseline.
- **How long each stage takes**: retrieval, rerank, agent turns, answer.
- **What it costs**, per contender. Ragson shows the number of model calls before you start.
- **Why a case failed**: the stage, the passage that was missing, and the reason.

No spreadsheets, no notebooks, no guessing. It runs on your machine, and your documents and keys stay there.

<p align="center">
  <img src=".github/assets/results.webp" alt="The result of an experiment: a verdict that ranks four contenders by correct answers, a head to head win-rate matrix, and the latency and cost of each contender by stage." width="100%">
  <br><sub>The result of one experiment: 4 contenders, 40 test questions. <i>Sample data.</i></sub>
</p>

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose 2.30 or later, on Windows, macOS or Linux, and an API key from a model provider.

```bash
git clone https://github.com/i-have-a-noctule/ragson.git
cd ragson
cp .env.example .env
docker compose up
```

`.env` is the one place for every setting, in groups. Put the key of your model provider in group 1, or add it later in the console. You can leave everything else empty: an empty value uses the default and turns nothing on.

The first start downloads the images of the latest release, so it takes a few minutes. Then:

1. Open the setup link that the terminal prints, and choose a username and a password. That creates the admin account and signs you in.
2. Connect your coding agent, or skip that step.
3. If you left the provider key empty, add your model provider on the **Models** screen.

Next time, open **http://localhost:8080**.

### Everyday commands

| Command | What it does |
|---|---|
| `docker compose up -d` | Start Ragson in the background. `docker compose logs server` shows the log of the app, with the setup link |
| `docker compose down` | Stop Ragson and keep your data |
| `docker compose up` | Start Ragson, or apply a change in `.env` |
| `docker compose pull` | Download the latest release. Run `git pull` before it and `docker compose up` after it. To stay on one version, set `RAGSON_VERSION` in `.env` |
| `docker compose up --build` | Build Ragson from the code in this folder, in place of the download |
| `docker compose exec server python -m ragson_server.admin_cli reset-password` | Set a new admin password and end every session |
| `docker compose down -v` | Delete all the data of Ragson and start from zero |

The [admin account guide](apps/site/src/content/docs/running-locally/admin-account.md) explains the setup link, the sign-in and where the keys are stored.

## Your first experiment

The console guides each step. A step that is not done shows in the sidebar under **Get started**.

| Step | Where | What you do |
|---|---|---|
| 1. Add documents | **Knowledge bases** → New knowledge base | Upload PDFs, Office files, Markdown, spreadsheets or images. Ragson reads them, organises them, and builds a first index. |
| 2. Get test questions | **Test sets** → New test set | Write your questions with the expected answers, import a file, or let a model generate them from your documents. |
| 3. Pick the contenders | **Experiments** → New experiment | Start from a baseline and add contenders. Change one thing per contender, or sweep one setting over several values. |
| 4. Read the verdict | The experiment | The Overview shows the winner. The other tabs show the evidence: scoreboard, latency, categories and every question. |

## How it works

<p align="center">
  <img src=".github/assets/pipeline.webp" alt="The nine stages: documents, chunk and index, query enrichment, retrieve, rerank, answer, judge, audit, verdict." width="100%">
</p>

Every contender is a pipeline built from these stages. Ragson runs all contenders on the same test set and records each stage, so a difference in the result always has a cause you can see.

<p align="center">
  <img src=".github/assets/builder.webp" alt="The New experiment screen: four contenders, the pipeline of the open contender stage by stage, and the estimate of about 480 model calls before you start." width="100%">
  <br><sub>Each contender says what it changes. Before you start, Ragson shows how many model calls the run will make. <i>Sample data.</i></sub>
</p>

## What you can compare

| Comparison | Example |
|---|---|
| **Architectures** | Simple vector search, hybrid BM25, hybrid with rerank, evidence judge, knowledge graph, entity graph, agentic |
| **Query enrichment** | Routing to root folders, rewriting, decomposition, expansion, hypothetical answer: each one on or off |
| **Settings** | Chunking and index (parent passages, contextual retrieval, late chunking), document parser (Docling, a vision model, Mistral OCR, LlamaParse, Azure), vector size, int8 and binary vectors, passage diversity, number of candidates, `top_k`, minimum similarity score, answer prompt |
| **Models** | Embedding model, reranker, answer model, per contender |
| **One setting at a time** | A sweep: one baseline, one parameter changed across runs (for example `top_k` from 3 to 10) |

### How answers are scored

Each answer gets two kinds of scores. One judge model scores every contender, so the comparison is fair.

| Judge (one model call per answer) | Deterministic (no model call) |
|---|---|
| Correctness, completeness, faithfulness to the passages, relevance | Source recall, hit rate@k, precision@k, MRR, nDCG, ROUGE-L, unsupported figures, hallucinated characters (local LettuceDetect model) |

<table>
  <tr>
    <td width="50%"><img src=".github/assets/judge.webp" alt="One answer, judged: correctness 97%, completeness 84%, source recall 100%, MRR 50%, nDCG 81%, unsupported figures 0."></td>
    <td width="50%"><img src=".github/assets/failed.webp" alt="Why a case failed: the expected source ranked 14th, below top_k 5, so the answer model never read it."></td>
  </tr>
  <tr>
    <td><sub>Every answer shows its judge scores and its retrieval metrics.</sub></td>
    <td><sub>A failed case names the stage and the cause. You open the audit of that answer to see each passage.</sub></td>
  </tr>
</table>

## Works with what you already use

- **Model providers:** OpenRouter, Vercel AI Gateway, OpenAI, Anthropic, Google AI Studio, Vertex AI, Azure OpenAI, Azure AI Foundry, AWS Bedrock, Mistral, Groq, Cerebras, xAI, DeepSeek, Z.ai, Together AI, Fireworks AI, Cohere, Jina AI, Voyage AI, Ollama, any OpenAI-compatible or Anthropic-compatible endpoint, and local models (sentence-transformers).
- **Vector stores:** Qdrant (default), Chroma, pgvector, Weaviate, Pinecone, Elasticsearch, OpenSearch, Milvus, LanceDB, AWS S3 Vectors.
- **Graph stores:** Memgraph (default), Neo4j, FalkorDB, LadybugDB.
- **BM25:** SQLite FTS5 (default, built in), Elasticsearch, OpenSearch.
- **App database:** PostgreSQL (default), SQLite.

## Use it from a coding agent

Ragson includes an MCP server, so a coding agent can create knowledge bases, run experiments and read the verdict for you. It runs on port 8765:

```bash
claude mcp add --scope user --transport http ragson http://localhost:8765/mcp
```

The **MCP** screen in the console shows the steps for other hosts, the tools, and the agents that are connected.

## Contributing

Ask questions and share ideas in [Discussions](https://github.com/i-have-a-noctule/ragson/discussions). Issues and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first: it explains how to work on the code, the rules and the checks. Report security problems as [`SECURITY.md`](SECURITY.md) describes, and follow the [code of conduct](CODE_OF_CONDUCT.md). The changes of each version are in the [releases](https://github.com/i-have-a-noctule/ragson/releases) and in [`CHANGELOG.md`](CHANGELOG.md).

## License

Ragson is free software under the [GNU Affero General Public License v3.0](LICENSE).
