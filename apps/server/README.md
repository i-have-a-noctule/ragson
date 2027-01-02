# ragson-server

API para ejecutar y **comparar arquitecturas RAG** sobre bases de conocimiento en formato
OKF (Open Knowledge Format v0.2). Siete estrategias RAG intercambiables tras una interfaz
unificada, ingesta a ChromaDB (vectores) + Neo4j (grafo) + BM25 (léxico), chat y juez vía
OpenRouter, y embeddings a elegir por petición: OpenRouter o modelos locales.

## Arquitectura

Arquitectura por capas explícitas: `api/` (HTTP) → `application/` (orquestación y casos
de uso) → `domain/` (lógica de negocio pura) → `infrastructure/` (persistencia y
clientes externos). `composition.py` es la raíz de composición única.

```
api/                    # Capa HTTP: slices verticales por recurso
├── rag/                #   router + dependencies (una ejecución y catálogo de parámetros)
├── experiments/        #   router + dependencies
├── knowledge_bases/    #   router + schemas + dependencies
├── health.py           #   router fino (recurso delgado)
├── dependencies.py     #   guardas compartidas (readiness, errores upstream)
└── schemas.py          #   DTOs HTTP compartidos (HealthStatus)
application/            # Capa de servicio: orquestación y casos de uso
├── jobs/               #   experimentos por contendientes (asyncio) + post_execution
├── execution.py        #   execute_query + catálogo de parámetros
├── ingestion/          #   pipeline incremental a Chroma/Neo4j + preview de chunking
├── indexes/            #   ciclo de vida de índices de chunking
└── knowledge_bases/    #   bootstrap, ingesta, read-models de estado
domain/                 # Lógica de negocio pura (sin clientes I/O)
├── core/               #   kernel compartido: Chunk/RetrievedChunk/RAGResult + latencia
├── strategies/         #   RAGQuery + 7 estrategias (Strategy) + parámetros por estrategia
├── retrieval/          #   Vector / BM25 / Hybrid (RRF) / Graph retrievers
├── reranking/          #   Reranker (Protocol) + decision model + evidence judge
├── chunking/           #   6 chunkers (Strategy) + config de chunking + IngestionReport
├── evaluation/         #   Gates anti-alucinación, métricas, scorecards y calibración
└── knowledge/          #   OKF v0.2: schemas + loader permisivo
infrastructure/         # Persistencia y clientes externos (named por rol)
├── stores/             #   VectorStore/GraphStore (Protocol) + Chroma/Neo4j + metadata
├── llm/                #   EmbeddingProvider/LLMProvider (Protocol) + OpenRouter + locales
├── tracing/            #   TracingRuntime (Protocol) + no-op
├── model_clients/      #   LettuceDetect + juez Jev (Decisions API)
└── testsets.py         #   carga de testsets de evaluación (JSON)
composition.py          # Raíz de composición única (providers + lifespan)
```

Cada puerto es una abstracción propia (`Protocol`) con implementaciones intercambiables;
las siete estrategias comparten el mismo esquema de entrada (`RAGQuery`) y salida
(`RAGResult`), con `trace` por estrategia para comparar en lote. La dirección de
dependencias es siempre hacia dentro: `api → application → domain ← infrastructure`.

### Estrategias

| Nombre | Pipeline |
|---|---|
| `simple` | búsqueda semántica |
| `hybrid_bm25` | vector + BM25 fusionados con RRF |
| `hybrid_bm25_rerank` | híbrido + modelo de rerank (cross-encoder local por defecto) o modelo de decisión |
| `evidence_judge` | híbrido + evidence judge: LLM-as-judge que pondera relevancia, trust tier, status y staleness |
| `knowledge_graph` | siembra vectorial → expansión en grafo Neo4j → decay por saltos |
| `just_grep` | agente que busca en el texto de los archivos con `grep` / `glob` / `read_file`, sin índice; también `follow_links`, `read_document` y `query_table` |

Cada tabla de un CSV o Excel tiene una tarjeta en el índice. Cuando la búsqueda de cualquier estrategia
con índice encuentra esa tarjeta, el modelo puede consultar las filas de esa tabla con `query_table`
(`max_table_queries`, 3 por defecto). `just_grep` ve todas las tablas.

## Embeddings

Tres opciones seleccionables **por petición** (parámetro `embedding` en `/rag/execute`,
`POST /experiments` (por contendiente), `POST /knowledge-bases/{id}/ingest` y query param en `GET /knowledge-bases`
y `GET /knowledge-bases/{id}/status`); `DEFAULT_EMBEDDING` fija la opción por defecto
cuando la petición no lo indica:

| Opción | Modelo | Notas |
|---|---|---|
| `openrouter` | `EMBEDDING_MODEL` (p. ej. `openai/text-embedding-3-small`) | vía API; requiere `OPENROUTER_API_KEY` |
| `bge_m3` | `BAAI/bge-m3` (1024 dim, 8192 tokens, multilingüe) | local, sentence-transformers |
| `qwen3_embedding` | `Qwen/Qwen3-Embedding-0.6B` (1024 dim, líder MTEB abierto) | local; las consultas se codifican con el prompt `query` del modelo |

Cada modelo mantiene **su propia colección de Chroma por KB** (el nombre de la colección
incluye un digest del modelo): para consultar con una opción, esa opción debe haber
ingerido la KB (si no, el API responde 409 indicando que ingestes primero). El
auto-bootstrap del arranque solo sincroniza la opción por defecto.

Notas:
- La primera petición con un modelo local descarga los pesos al caché de Hugging Face
  (`HF_HOME`, por defecto `~/.cache/huggingface`) y los mantiene en memoria (~2 GB por
  modelo; ~3-4 GB con ambos residentes).
- Con embeddings locales, `OPENROUTER_API_KEY` solo hace falta para chat y juez (toda
  estrategia genera la respuesta vía LLM).
- Añadir una opción nueva = una entrada en `EMBEDDING_FACTORIES`
  (`infrastructure/llm/registry.py`).

## Puesta en marcha

Requisitos: Python 3.12+, uv, Docker. Todos los comandos se ejecutan desde la raíz del
monorepo (allí viven `.env`, `data/` y `examples/`).

```bash
make infra-up                        # Neo4j (7474/7687) + Chroma (8010)
cp .env.example .env                 # pon tu OPENROUTER_API_KEY
make install
make dev-server
```

Verifica: `curl localhost:8000/health` → `{"status": "ok", "vector_store": true, "graph_store": true}`.
La documentación interactiva queda en `http://localhost:8000/docs`.

El `CHAT_MODEL` debe soportar tool calling (para la estrategia `just_grep`).

## Evaluación

Cada respuesta se puntúa, tenga o no respuesta esperada:

- `POST /rag/execute`: se evalúa **en segundo plano** tras responder (sin latencia
  extra).
- `POST /experiments`: ejecuta un testset con respuestas esperadas contra una lista de
  **contendientes** (cada uno con su estrategia, índice, parámetros y modelos) y devuelve un
  scorecard por contendiente. Cada `run` incluye `evaluation` (más el acuerdo entre los
  contendientes del mismo caso).

**Gates** (si uno falla, la respuesta falla):

| Gate | Qué detecta | Ajuste |
|---|---|---|
| `unsupported_figures` | números, fechas, horas, versiones, ids, código o nombres propios que no aparecen ni en los chunks ni en la pregunta | determinista |
| `hallucination_detector` | fracción de la respuesta marcada por LettuceDetect (`HALLUCINATION_DETECTOR_MODEL`, local, multilingüe) | `EVALUATION_MAXIMUM_HALLUCINATED_FRACTION` |
| `retrieval_answer_mismatch` | respuesta segura con contexto poco relacionado (similitud pregunta–chunk con el mismo modelo de embeddings) | `EVALUATION_MINIMUM_CONTEXT_SIMILARITY` |

**Métricas sin respuesta esperada:** `sentence_support` (solapamiento léxico por frase;
`null` si respuesta y contexto están en idiomas distintos), `citations_outside_context_count`,
`question_context_similarity`, `over_refusal`, `cross_strategy_agreement` (lotes de ≥3
ejecuciones) y, solo en `just_grep`, `tool_call_count`, `duplicate_search_count` y
`evidence_path_score` (citas que el agente leyó con `read_file`).

**Métricas con respuesta esperada** (solo `/experiments`): `correctness_probability`
(Jev de TypeSafe vía la Decisions API de OpenRouter con `OPENROUTER_API_KEY`;
modelo en `JEV_MODEL`), `token_recall`,
`source_recall`, `mean_reciprocal_rank` y `normalized_discounted_cumulative_gain` contra
`expected_source_paths`.

```bash
curl -X POST localhost:8000/experiments -H 'content-type: application/json' -d '{
  "name": "top_k sweep",
  "testset_id": "demo_acme_corp",
  "knowledge_base_id": "demo_acme_corp",
  "contenders": [
    {"contender_id": "simple-top-k-3", "strategy": "simple", "parameters": {"simple": {"top_k": 3}}},
    {"contender_id": "simple-top-k-8", "strategy": "simple", "parameters": {"simple": {"top_k": 8}}},
    {"contender_id": "just-grep", "strategy": "just_grep",
     "providers": {"llm": {"connection_id": "env:openrouter", "model": "openai/gpt-4.1"}}}
  ],
  "providers": {},
  "baseline_contender_id": "simple-top-k-3"
}'
# → 202 {"experiment_id": "..."}; GET /experiments/{experiment_id} devuelve contenders[]
#   (con sus provider_selections efectivas), cases[].runs[] (cada run nombra su
#   contender_id), scorecards[] (uno por contendiente: media + IC 95 % bootstrap por
#   métrica, y diferencia pareada contra el contendiente baseline) y calibration
```

Un contendiente hereda las `providers` compartidas rol a rol: solo cambia los roles que
indica. `decision` (el juez de correctness) solo se elige en las compartidas, nunca por
contendiente, así que todos los contendientes se juzgan con el mismo modelo.

Los testsets de ejemplo viven en `examples/testsets/{testset_id}.json` (`EVALUATION_TESTSETS_DIRECTORY`).
`calibration` sirve para fijar los umbrales: muestra cuántas veces cada gate coincide con
Jev y, por señal, el AUROC y el umbral que mejor separa respuestas correctas de incorrectas.

Notas:
- La primera evaluación descarga el modelo del detector (~600 MB a `HF_HOME`) y lo
  mantiene en memoria (~900 MB).
- Límites conocidos: las comprobaciones léxicas no ven paráfrasis, números escritos en
  palabra ("three") ni cifras calculadas (p. ej. un 20 % derivado de una fórmula); con
  27 preguntas los intervalos de confianza son anchos.
- La evaluación en segundo plano de `/rag/execute` vive en el proceso: si el servidor se
  detiene antes de terminar, esas puntuaciones se pierden.

## Versiones mínimas soportadas

Cada conexión de Infrastructure comprueba la versión del servidor al conectarse. Si es más antigua que el mínimo, la prueba de conexión queda en `unsupported`, la conexión no puede activarse y el backend no la usa (503). Los mínimos están en `infrastructure/connections/registry.py` (`minimum_server_version`) y la UI los muestra en Infrastructure → Supported versions.

| Pieza | Mínimo | Motivo |
|---|---|---|
| PostgreSQL (base de datos de la app) | 10 | psycopg 3 |
| PostgreSQL con pgvector | 13 | extensión pgvector 0.8 |
| SQLite | 3.24 | `INSERT … ON CONFLICT DO UPDATE` |
| Qdrant | 1.18 | qdrant-client 1.19 (±1 versión menor) |
| Weaviate | 1.27 | weaviate-client v4 |
| Neo4j | 4.4 | protocolo Bolt más antiguo del driver |
| Chroma | 1.0 | API v2 del cliente chromadb 1.x |
| Pinecone | — | servicio gestionado, sin versión de servidor |

## Experimentos guardados

Cada experimento terminado se guarda en la base de datos de la app (SQLite por defecto;
PostgreSQL desde Infrastructure) con sus contendientes, respuestas, pasajes, traza,
latencia, tokens, evaluación y scorecards. `POST /rag/execute` no guarda nada: responde y
puntúa su traza en segundo plano.

- Con `builtin:sqlite` el fichero es `./data/rag.sqlite3` (`HISTORY_DATABASE_PATH`); el backend
  lo crea. Los testsets de `examples/testsets/` se importan a la base de datos activa al arrancar.
- `GET /experiments?limit=50` lista los resúmenes, del más nuevo al más antiguo;
  `GET /experiments/{experiment_id}` devuelve el experimento completo y
  `GET /experiments/{experiment_id}/comparison?baseline_experiment_id=...` compara cada
  contendiente con el contendiente equivalente del otro experimento.
- Los experimentos guardados antes de los contendientes se leen como un contendiente por
  estrategia e índice (`<estrategia>-<índice>`). La tabla o colección `executions` del antiguo
  historial ya no se lee ni se escribe, y no se borra.

## Tests

```bash
make test-unit          # sin contenedores
make test-integration   # con los almacenes reales, en Docker
make lint
```

### Validación del formato OKF

El formato de las bases de conocimiento se valida con dos linters incluidos como
dependencias de desarrollo (`okflint`, `okf-schema`; manifiesto en `examples/okf-base.yaml`):

```bash
uv run okf-check   # ejecuta ambos y resume (exit 1 en error)
```

Individualmente:

```bash
uv run okf-schema validate --path examples/knowledge_bases/demo_acme_corp --strict   # esquema frontmatter
uv run okflint validate                                              # gate de convenciones (exit 1 en error)
```
