<p align="center">
  <img src=".github/assets/banner-catalogue.webp" alt="Every way to build a RAG, on one bench. Black books float over a marble pedestal." width="100%">
</p>

<p align="center">
  <a href="https://github.com/i-have-a-noctule/ragson/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/i-have-a-noctule/ragson/ci.yml?branch=develop&style=flat-square&label=CI&color=b6abff" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-b6abff?style=flat-square" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/runs%20with-Docker-b6abff?style=flat-square" alt="Runs with Docker">
  <img src="https://img.shields.io/badge/MCP-ready-b6abff?style=flat-square" alt="MCP ready">
</p>

<p align="center">
  <a href="https://ragson.dev"><b>Website</b></a> ·
  <a href="#quick-start"><b>Quick start</b></a> ·
  <a href="https://github.com/i-have-a-noctule/ragson/discussions"><b>Discussions</b></a> ·
  <a href="README.es.md"><b>Español</b></a>
</p>

**Ragson compares RAG pipelines on your own documents.** Choose from the parts below, run them on the same questions, and get one verdict on quality, speed and cost.

<table>
  <tr>
    <td width="33%" valign="top"><img src=".github/assets/card-architectures.webp" alt="Marble blocks that fit together" width="100%"><h3>Architectures</h3>Simple, hybrid BM25, hybrid with rerank, evidence judge, knowledge graph, entity graph and just grep.</td>
    <td width="33%" valign="top"><img src=".github/assets/card-enrichment.webp" alt="A prism that splits one beam into several" width="100%"><h3>Query enrichment</h3>Routing, rewriting, decomposition, expansion and hypothetical answer.</td>
    <td width="33%" valign="top"><img src=".github/assets/card-index.webp" alt="A column of stone discs with different textures" width="100%"><h3>Indexes</h3>Chunk strategies, parent passages, contextual retrieval, late chunking and six ways to read a file.</td>
  </tr>
  <tr>
    <td valign="top"><img src=".github/assets/card-retrieval.webp" alt="A sphere covered in points" width="100%"><h3>Vectors</h3>Your embedding model, shorter vectors, and int8 or binary formats, in ten vector stores.</td>
    <td valign="top"><img src=".github/assets/card-rerank.webp" alt="Floating slabs with the top one lit" width="100%"><h3>Rerankers</h3>Local cross-encoders, Cohere, Voyage AI, Jina AI, or a decision model.</td>
    <td valign="top"><img src=".github/assets/card-judge.webp" alt="A micrometer on a pedestal" width="100%"><h3>Metrics</h3>One judge for every answer, retrieval checks, and the metrics you write yourself.</td>
  </tr>
</table>

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Compose 2.30 or later, and a model provider: an API key, such as OpenRouter or OpenAI, or [your ChatGPT subscription](#faq) with local embedding models. It works on Windows, macOS and Linux.

```bash
git clone https://github.com/i-have-a-noctule/ragson.git
cd ragson
cp .env.example .env
docker compose up
```

1. Open the setup link that the terminal prints, and create your admin account.
2. Connect your coding agent, or skip that step.
3. Add your model provider on the **Models** screen.

Next time, open **http://localhost:8080**.

> [!TIP]
> No documents ready? Ragson comes with a demo company handbook and 40 test questions. Build its index, then run your first comparison.

<p align="center">
  <img src=".github/assets/results.webp" alt="The result of an experiment with sample data: the pipeline with the best balance, the fastest and cheapest one, and the right answers, the wait and the price of four pipelines." width="100%">
  <br><sub>One experiment: 4 pipelines, 40 questions. Sample data.</sub>
</p>

## How answers are scored

One judge scores every pipeline, so the comparison is fair.

| Judge, one model call per answer | Checks with no provider call |
|---|---|
| Correctness, completeness, faithfulness, relevance | Source recall, hit rate@k, precision@k, MRR, nDCG, ROUGE-L, unsupported figures, hallucinated characters (local model) |

You can also write your own metric in plain words, and test it before you use it.

## Use it from a coding agent

Ragson includes an MCP server. Your agent can add documents, build indexes, run experiments and read the verdict.

```bash
claude mcp add --scope user --transport http ragson http://localhost:8765/mcp
```

The **MCP** screen has the steps for Codex, Gemini CLI, Cursor, GitHub Copilot and other hosts.

## Public benchmarks, ready to install

Install a public benchmark from the **Knowledge bases** screen, with its documents and its questions.

| Benchmark | Documents | Questions | What it tests |
|---|---|---|---|
| [MultiHop-RAG](https://arxiv.org/abs/2401.15391) | 609 news articles | 2,556 | Answers that need two or more articles |
| [FRAMES](https://arxiv.org/abs/2409.12941) | 2,461 Wikipedia articles | 824 | Facts, numbers and dates from several pages |

## Works with what you use

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/works-with-dark.webp">
    <img src=".github/assets/works-with-light.webp" alt="OpenRouter, OpenAI, Anthropic, Gemini, Azure OpenAI, Bedrock, Mistral, Cohere, Groq, Ollama, Voyage AI, Hugging Face, Qdrant, pgvector, Chroma, Weaviate, Pinecone, Milvus, Elasticsearch, OpenSearch, LanceDB, Neo4j, Memgraph and FalkorDB." width="100%">
  </picture>
</p>

Also your ChatGPT, OpenCode Go or Ollama Cloud subscription, Vertex AI, xAI, DeepSeek, Cerebras, Together AI, Fireworks AI, Jina AI, S3 Vectors and any OpenAI-compatible endpoint.

## Your data, your machine

<p align="center">
  <img src=".github/assets/local.webp" alt="A server rack and a glass cloud, joined by one thin line." width="100%">
</p>

| Stays on your machine | Goes to the services you connect |
|---|---|
| Your files, indexes, test sets and results | The text and questions that your models need to embed, answer and judge |
| Your saved API keys | The pages you send to a hosted document parser |
| | Your indexes, if you choose a cloud store such as Pinecone |

Every port opens only on `127.0.0.1`. To keep model calls local too, use Ollama for answers, local embedding models and rerankers, and an OpenAI-compatible server on your machine for the judge.

## Is Ragson for you?

**Yes, if** you are choosing how to build a RAG, or you want proof before you change the one you have.

**No, if** you need a RAG to serve your users in production. Ragson finds the best setup. You build it in your own app.

**Not yet, if** you need accounts for a team. Ragson is a local tool for one person.

## FAQ

<details>
<summary><b>Do I need to write code?</b></summary>
<br>
No. You do everything in the console, or you ask your coding agent.
</details>

<details>
<summary><b>Do I need test questions?</b></summary>
<br>
Yes, but Ragson can write them from your documents. Read them before you trust them.
</details>

<details>
<summary><b>Can I use local models?</b></summary>
<br>
Yes. Connect Ollama or any OpenAI-compatible endpoint. Local embedding models and rerankers need no key. Ollama cannot run the judge, so the judge needs another provider.
</details>

<details>
<summary><b>Can I use my ChatGPT subscription instead of paying for an API key?</b></summary>
<br>
Yes. Sign in with your own ChatGPT account, and your subscription writes the answers and the test sets, so you test your RAG pipelines with no extra API bill for them. In Models, choose Add connection, then ChatGPT subscription.
<br><br>
It does not cover embeddings, rerankers or the judge. Local embedding models and rerankers are free and need no key. The judge needs an API key or your own server, or you can turn it off and compare with the other checks.
<br><br>
OpenCode Go and Ollama Cloud subscriptions work too, with their API key, and both can run the judge. OpenCode made Go for coding agents, and it [can limit your plan for other use](https://opencode.ai/docs/console/go/).
<br><br>
OpenAI decides which accounts can use ChatGPT here, and its limits apply. An experiment that reaches the limit stops, and you can resume it later. Sign in from a console on your own computer.
</details>

<details>
<summary><b>Can I expose it on the internet?</b></summary>
<br>
No. Ragson is a local tool for one person. See <a href="SECURITY.md">SECURITY.md</a>.
</details>

<details>
<summary><b>Can I use it at work?</b></summary>
<br>
Yes. The AGPL lets you use it inside a company. If you change Ragson and let other people use it over a network, you must offer them your changes.
</details>

## Inside the repository

| Path | What it is |
|---|---|
| [`packages/sdk`](packages/sdk) | The RAG parts: chunkers, retrievers, rerankers, strategies, metrics |
| [`apps/server`](apps/server) | The FastAPI server that runs experiments |
| [`apps/console`](apps/console) | The web console, in React |
| [`apps/cli`](apps/cli) | The command line and the MCP server |
| [`apps/site`](apps/site) | The website and the docs |

To run it from the code, follow [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Contributing

Questions and ideas go to [Discussions](https://github.com/i-have-a-noctule/ragson/discussions). Issues and pull requests are welcome: read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. Report security problems as [`SECURITY.md`](SECURITY.md) describes.

## License

Ragson is free software under the [GNU AGPL v3.0](LICENSE).

<p align="center">
  <img src=".github/assets/closing.webp" alt="A bowler hat hangs from a peg on a black marble wall." width="100%">
</p>
