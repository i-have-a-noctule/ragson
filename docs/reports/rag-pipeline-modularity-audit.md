# RAG pipeline modularity audit (Strategy pattern)

Date: 2026-12-06. Scope: `packages/rag-sdk`, the server factories in `apps/server`, and the strategy maps in `apps/web-frontend-ui`.

## 1. Verdict

Most of the pipeline follows the Strategy pattern. Each SDK family has an ABC, a `@final` public method, `_`-prefixed hooks and a `Name` enum.

Five parts of the pipeline do not have a base class. You cannot add an alternative to them without a change to the code that calls them:

1. Answer generation.
2. Rank fusion.
3. Lexical scoring and tokenization.
4. Context selection (the minimum score before a passage reaches the model).
5. Strategy registration and assembly.

## 2. Stage map

| Pipeline stage | Base class | Implementations | Status |
|---|---|---|---|
| Document conversion | `DocumentConverter` | Anydoc, Markdownify, Passthrough, ImageNotice, Routing | Modular |
| Source reading | `SourceDocumentReader` | ConvertedMarkdown | Modular (one implementation) |
| Bundle authoring | `BundleComposer`, `ConceptPlanner`, `TopicClusterer`, `TableDescriber`, `BundleValidator` | HybridTopic, SemanticTopic, Agentic; ScikitLearn; Template, LanguageModel; OKFSchema, OKFLint | Modular |
| Knowledge loading | `KnowledgeBaseLoader` | OKF | Modular (one implementation) |
| Chunking | `Chunker` | FixedSize, Recursive, Sentence, MarkdownHeadings, Semantic, WholeDocument | Modular |
| Embedding | `EmbeddingModel` | LiteLLM, SentenceTransformers | Modular |
| Vector storage | `VectorStore` | Chroma, Qdrant, pgvector, Pinecone, Weaviate | Modular |
| Graph storage | `GraphStore` | Neo4j | Modular |
| Table storage | `TableStore` | SQLite | Modular |
| Ingestion | none (`IngestionPipeline` is concrete) | one | Acceptable: its parts are injected |
| Query transformation | none (`QueryExpansionRetriever` wraps a retriever) | multi-query only | **Gap G4** |
| Retrieval | `Retriever` | Vector, BM25, Hybrid, Graph, QueryExpansion | Modular |
| Lexical scoring | none (`LexicalIndex` calls `BM25Okapi`) | BM25 Okapi, English stopwords | **Gap G3** |
| Rank fusion | none (`fuse_by_reciprocal_rank` function) | RRF only | **Gap G2** |
| Reranking | `Reranker` | CrossEncoder, LiteLLM, OpenRouter, Vercel, LLMListwise, EvidenceJudge | Modular |
| Context selection | none | inside `RerankAndAnswerStrategy._eligible` | **Gap G5** |
| Answer generation | none (`AnswerGenerator` is concrete) | one prompt | **Gap G1** |
| Agent tools | `AgentTool` | Search, ReadConcept, FollowLinks, ReadDocument, QueryTable | Modular |
| RAG strategy | `RAGStrategy` (+ `RetrieveAndAnswerStrategy`, `RerankAndAnswerStrategy`) | 7 strategies | Modular class, **closed registration (G6)** |
| Language model | `LanguageModel`, `DecisionModel` | LiteLLM | Modular |
| Prompts | `Prompt` | 8 prompts | Modular |
| Evaluation | `Metric`, `Gate`, `HallucinationDetector`, `CorrectnessJudge` | 14 metrics, 3 gates, LettuceDetect, DecisionJudge | Modular, fixed list (G8) |
| Tracing | `TracingRuntime` | Noop, Recording | Modular |

## 3. Gaps, most important first

### G1. Answer generation has no base class (high)

- `strategies/answer_generator.py`: `AnswerGenerator` is a concrete class with one fixed `AnswerPrompt`.
- `RetrieveAndAnswerStrategy` and `RerankAndAnswerStrategy` accept only this class.
- Effect: you cannot compare answer styles (cite-then-answer, refine, compact context) on the same retrieval.
- Fix: add an `AnswerGenerator` ABC with `@final generate(AnswerRequest) -> GeneratedAnswer` and a `_generate` hook. Add `AnswerGeneratorName`. Move the current class to `answer_generators/single_prompt.py`.

### G2. Rank fusion is a function, not a strategy (high)

- `retrieval/rank_fusion.py`: `fuse_by_reciprocal_rank` is the only fusion method.
- `HybridRetriever` and `QueryExpansionRetriever` call it directly.
- Effect: you cannot sweep the fusion method (weighted fusion, relative score fusion, max score). Only the RRF smoothing constant is tunable.
- Fix: add a `RankFusion` ABC (`fuse(FusionRequest) -> FusionResult`) with `RankFusionName`. Inject it into both retrievers. Keep RRF as the default implementation.

### G3. Lexical scoring and tokenization are fixed (medium)

- `retrieval/lexical_index.py`: `LexicalIndex` always builds `BM25Okapi` and `tokenize` always uses `ENGLISH_STOPWORDS`.
- Effect: you cannot compare BM25+, BM25L or another language tokenizer. A Spanish knowledge base gets English stopwords.
- Note: `rank_bm25` is a vendor import inside a family, and `.importlinter` does not forbid it. The rule in `AGENTS.md` says vendor SDKs live in `integrations/`.
- Fix: add a `LexicalScorer` port (and a `Tokenizer` if needed). Move the `rank_bm25` code to `integrations/rank_bm25/`.

### G4. Query transformation is not a family (medium)

- Multi-query is a `Retriever` decorator (`QueryExpansionRetriever`) with its fusion and its prompt inside it.
- Effect: HyDE, query decomposition or a single rewrite each need a new retriever that copies the fan-out and fusion code.
- Fix: add a `QueryTransformer` ABC (`transform(query) -> QueryVariants`). Make one generic `TransformedQueryRetriever` that takes a transformer, a base retriever and a `RankFusion` (G2).

### G5. Context selection is not a stage (medium)

- `AGENTS.md` lists "a minimum similarity score for a passage to reach the model" as a comparison axis. No parameter or class for it exists in `strategies`, `retrieval` or `reranking`.
- The only selection logic is `RerankAndAnswerStrategy._eligible`, which drops passages that the evidence judge marks `irrelevant`.
- Fix: add a `ContextSelector` ABC between retrieval or rerank and the answer. Implementations: top-k cut, minimum score, judged-irrelevant drop, token budget. Then move `drop_irrelevant_passages` into it.

### G6. Strategy registration and assembly are closed (high)

The strategy classes use the Template Method pattern correctly. But five of the seven classes only set class attributes (`simple`, `hybrid_bm25`, `hybrid_bm25_rerank`, `knowledge_graph`, `multi_query`). The real difference between them (which retriever, which reranker) lives in the server.

To add one strategy today, you edit these places:

| Place | Edit |
|---|---|
| `strategies/schemas.py` | `StrategyName` Literal, a new `*Parameters` class, a new field on `StrategyParameterSet` |
| `strategies/catalog.py` | `STRATEGY_CLASSES` and the `match` in `parameters_for` |
| `strategies/rag_strategies/<name>.py` | the class |
| `rag_server/application/strategies/factory.py` | the `match` in `build` and a new `_<name>_strategy` method |
| `web-frontend-ui` | `strategy-catalog.ts`, `pipeline-stages.ts`, `explainer-scenes.ts`, `run-walkthrough.ts`, `run-trace.ts` |

That is 4 backend files plus the strategy, and 5 frontend files.

Fix:

1. Let each strategy declare its parameter model as a `ClassVar` (`parameters_model: ClassVar[type[StrategyParameters]]`). Replace `StrategyParameterSet` fields and `parameters_for` with a mapping keyed by name.
2. Move the assembly of each strategy next to it: a `StrategyBuilder` (or a `from_components` classmethod) that receives `StrategyComponents` and its parameters. The server factory then looks up the builder and calls it, with no `match`.
3. Let each strategy declare its pipeline stages (retrieve, fuse, rerank, select, answer). Send them in the strategy catalog endpoint, so the frontend reads them and does not keep its own `STRATEGY_PIPELINES` map.

### G7. Selection by `match` in the factories (low)

- `build_chunker`, `_build_vector_store`, `_build_graph_store`, the composer factory and `build_reranker` choose the class with `match` and `assert_never`.
- This is closed for change, but it gives an exhaustive type check and keeps vendor imports lazy. Keep it, unless you need third-party plugins.

### G8. Metrics and gates are a fixed list (low)

- `AnswerEvaluatorFactory.evaluator` creates a fixed list of 14 metrics and 3 gates.
- The `Metric` and `Gate` bases are correct. Only the registration is fixed. A registry keyed by `MetricName` lets a run choose its metrics.

### G9. Small couplings (low)

- `AgenticRAGStrategy` chooses its navigation prompt by a check on the `follow_links` tool name. A tool can declare the prompt guidance it needs instead.
- `TableStore`, `GraphStore`, `KnowledgeBaseLoader` and `SourceDocumentReader` have one implementation each. This is correct: the base exists, so a second one needs no change to callers.

## 4. What is correct now

- Every family has `base.py` with a `@final` public method, one request DTO and one result DTO.
- Vendors are behind `integrations/<vendor>/`, and `lint-imports` enforces it.
- Strategies declare `requirements`, and the server derives availability from them.
- `rag_sdk.testing` has fakes for the main ports, so you can test a new implementation without a vendor.
- The rerank fallback, the `[0, 1]` score check and the concept filter live in the bases, so every implementation gets them.

## 5. Recommended order

| Order | Gap | Why first | Size |
|---|---|---|---|
| 1 | G6 strategy registration | Every new architecture pays this cost | Medium: SDK, server, API catalog, frontend |
| 2 | G1 answer generation | A new comparison axis with a small change | Small |
| 3 | G2 rank fusion | Unblocks G4 and a fusion sweep | Small |
| 4 | G5 context selection | Delivers an axis that `AGENTS.md` already promises | Medium |
| 5 | G4 query transformation | Depends on G2 | Medium |
| 6 | G3 lexical scoring | Also fixes the vendor import rule | Small |
| 7 | G8, G7, G9 | Only when a real need comes | Small |
