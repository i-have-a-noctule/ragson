# rag-server

API para ejecutar y **comparar arquitecturas RAG** sobre bases de conocimiento en formato
OKF (Open Knowledge Format v0.2). Siete estrategias RAG intercambiables tras una interfaz
unificada, ingesta a ChromaDB (vectores) + Neo4j (grafo) + BM25 (léxico), chat y juez vía
OpenRouter, y embeddings a elegir por petición: OpenRouter o modelos locales
(sentence-transformers).

## Arquitectura

Arquitectura por capas explícitas: `api/` (HTTP) → `application/` (orquestación y casos
de uso) → `domain/` (lógica de negocio pura) → `infrastructure/` (persistencia y
clientes externos). `composition.py` es la raíz de composición única.

```
api/                    # Capa HTTP: slices verticales por recurso
├── rag/                #   router + dependencies (execution/batch)
├── evaluations/        #   router + dependencies
├── knowledge_bases/    #   router + schemas + dependencies
├── history/            #   router
├── health.py           #   router fino (recurso delgado)
├── dependencies.py     #   guardas compartidas (readiness, errores upstream)
└── schemas.py          #   DTOs HTTP compartidos (HealthStatus)
application/            # Capa de servicio: orquestación y casos de uso
├── jobs/               #   trabajos de lote/evaluación (asyncio) + post_execution
├── executions.py       #   registro/carga de ejecuciones en el historial
├── execution.py        #   execute_query + catálogo de parámetros
├── ingestion/          #   pipeline incremental a Chroma/Neo4j + preview de chunking
├── indexes/            #   ciclo de vida de índices de chunking
└── knowledge_bases/    #   bootstrap, ingesta, read-models de estado
domain/                 # Lógica de negocio pura (sin clientes I/O)
├── core/               #   kernel compartido: Chunk/RetrievedChunk/RAGResult + latencia
├── strategies/         #   RAGQuery + 7 estrategias (Strategy) + parámetros por estrategia
├── retrieval/          #   Vector / BM25 / Hybrid (RRF) / Graph retrievers
├── reranking/          #   Reranker (Protocol) + LLM listwise + evidence judge
├── chunking/           #   6 chunkers (Strategy) + config de chunking + IngestionReport
├── evaluation/         #   Gates anti-alucinación, métricas, scorecards y calibración
└── knowledge/          #   OKF v0.2: schemas + loader permisivo
infrastructure/         # Persistencia y clientes externos (named por rol)
├── stores/             #   VectorStore/GraphStore (Protocol) + Chroma/Neo4j + metadata
├── history/            #   historial de ejecuciones en SQLite (./data/rag.sqlite3)
├── llm/                #   EmbeddingProvider/LLMProvider (Protocol) + OpenRouter + locales
├── tracing/            #   TracingRuntime (Protocol) + no-op + Langfuse
├── model_clients/      #   LettuceDetect + juez Jev (Decisions API)
└── datasets.py         #   carga de datasets de evaluación (JSON)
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
| `hybrid_bm25_rerank` | híbrido + reranker LLM listwise |
| `evidence_judge` | híbrido + evidence judge: LLM-as-judge que pondera relevancia, trust tier, status y staleness |
| `knowledge_graph` | siembra vectorial → expansión en grafo Neo4j → decay por saltos |
| `multi_query` | N variantes de la pregunta (LLM) → recuperación por variante → fusión RRF |
| `agentic` | agente con herramientas `search` / `read_concept` / `follow_links` |

## Embeddings

Tres opciones seleccionables **por petición** (parámetro `embedding` en `/rag/execute`,
`/rag/batch`, `POST /knowledge-bases/{id}/ingest` y query param en `GET /knowledge-bases`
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

Requisitos: Python 3.11+, uv, Docker. Todos los comandos se ejecutan desde la raíz del
monorepo (allí viven `.env`, `data/` y `evaluation_datasets/`).

```bash
make infra-up                        # Neo4j (7474/7687) + Chroma (8010) + Langfuse
cp .env.example .env                 # pon tu OPENROUTER_API_KEY y los secretos de Langfuse
make install
make dev-server
```

Verifica: `curl localhost:8000/health` → `{"status": "ok", "vector_store": true, "graph_store": true}`.
La documentación interactiva queda en `http://localhost:8000/docs`.

El `CHAT_MODEL` debe soportar tool calling (para la estrategia `agentic`).

## Observabilidad: Langfuse self-hosted

El mismo `docker-compose.yml` incluye [Langfuse v4](https://langfuse.com/self-hosting)
(autoalojado) para trazas LLM, basado en el
[compose oficial](https://github.com/langfuse/langfuse/blob/main/docker-compose.yml):
`langfuse-web` + `langfuse-worker` sobre Postgres 17, ClickHouse 25.12, Redis 7 y
MinIO (S3). Todos los secretos viven en `.env` (ver `.env.example`; los `CHANGEME`
del compose quedan anulados por esas variables).

| Servicio | Puerto host | Notas |
|---|---|---|
| Langfuse UI/API | `3001` | `http://localhost:3001` (3000 estaba ocupado en el host) |
| Worker | `127.0.0.1:3030` | solo loopback |
| MinIO (S3) | `9090` (API) / `127.0.0.1:9091` (consola) | bucket `langfuse` |
| Postgres / ClickHouse / Redis | `127.0.0.1:5432` / `8123`+`9000` / `6379` | solo loopback |

- Primer arranque: las migraciones de Postgres y ClickHouse tardan 2–3 min.
- Con las variables `LANGFUSE_INIT_*` en `.env`, el primer arranque crea la
  org `rag-backend-demo`, el proyecto `rag-backend` (con sus claves API
  `pk-lf-…`/`sk-lf-…`) y el usuario indicado; entra con ese email/contraseña.
- Ingesta (v4): OTLP en `POST /api/public/otel/v1/traces` con Basic Auth
  `pk-lf-…:sk-lf-…`. Flujo: web → MinIO (evento) → Redis (cola) → worker →
  ClickHouse (tablas `events_core`/`events_full`).
- Upgrades: `docker compose up --pull always` (migraciones en segundo plano).
- Requiere Docker con ≥ 2 CPUs; con la VM ajustada (p. ej. 4 GB/2 CPU) el worker
  puede registrar timeouts transitorios de Redis (`Socket timeout … 30000ms`):
  es el watchdog del cliente ante pausas del event loop por contención de CPU
  ([docs de caché](https://langfuse.com/self-hosting/deployment/infrastructure/cache));
  los reintentos se autorecuperan y subir la CPU del host los elimina.

### Trazas del pipeline RAG (SDK v4)

El backend instrumenta todo el pipeline con el SDK de Langfuse v4 (OTLP). Es
**self-bootstrap**: sin configuración extra, el backend reutiliza las claves
`LANGFUSE_INIT_PROJECT_*` que el propio docker-compose creó (`Settings` resuelve
`LANGFUSE_PUBLIC_KEY`/`LANGFUSE_SECRET_KEY` con fallback a esas claves). Sin
claves → modo no-op (tests incluidos). Sobrescrituras: `LANGFUSE_HOST`,
`LANGFUSE_TRACING_ENABLED`.

Qué se traza (raíz → spans anidados, nombres estables):

- `rag.{estrategia}` (raíz por `/rag/execute` y por estrategia en `/rag/batch`):
  input = consulta, output = respuesta (o `{"error": …}`), tags
  `[estrategia, embedding, idioma, single|batch]`, metadata con KBs, parámetros de la estrategia,
  modelos, tokens y latencia. Cada job de `/rag/batch` es una **sesión** de
  Langfuse (`session_id = job_id`): en la vista Sessions comparas las 7
  estrategias sobre la misma pregunta, lado a lado.
- Spans: `retrieve.vector` / `retrieve.bm25` (con los chunks completos y stats de
  scores), `fuse.reciprocal_rank_fusion`, `rerank.llm` / `rerank.evidence_judge`,
  `graph.seed` / `graph.expand` / `graph.rank`, `llm.variants`, `agent.tool:{nombre}`,
  `answer.synthesize`, `embed.query` / `embed.documents`.
- Generations: `llm.complete` / `llm.complete_with_tools` (modelo, prompts
  completos, output, tool calls y **tokens**, incluidos rerankers y juez).
- Ingesta: raíz `ingest.{kb}` con `ingest.load_bundle|chunk|embed|upsert|sync_graph`
  y el `IngestionReport` como output (también en el auto-bootstrap del arranque).

Implementación: `infrastructure/tracing/` (`TracingRuntime` Protocol + no-op +
adaptador Langfuse, wrappers transparentes de `LLMProvider`/`EmbeddingProvider`)
conectado en `api/composition.py`; la raíz de cada ejecución está en
`rag_strategies/service.py:execute_query`.

## Uso

```bash
# Al arrancar, el servicio auto-sincroniza todas las KBs (ver Auto-bootstrap).
# La ingesta manual sigue disponible si la necesitas:
curl -X POST localhost:8000/knowledge-bases/noctule_corp/ingest

# Ejecución simple
curl -X POST localhost:8000/rag/execute -H 'content-type: application/json' -d '{
  "query": "How many unused vacation days can carry over to the next fiscal year at Noctule Corp?",
  "strategy": "hybrid_bm25_rerank",
  "knowledge_base_ids": ["noctule_corp"],
  "parameters": {"hybrid_bm25_rerank": {"top_k": 5, "rerank_candidate_count": 20}}
}'

# Misma consulta con embeddings locales (requiere ingesta previa con esa opción):
curl -X POST localhost:8000/knowledge-bases/noctule_corp/ingest \
  -H 'content-type: application/json' -d '{"embedding": "bge_m3"}'
curl -X POST localhost:8000/rag/execute -H 'content-type: application/json' -d '{
  "query": "How many unused vacation days can carry over to the next fiscal year at Noctule Corp?",
  "strategy": "hybrid_bm25_rerank",
  "knowledge_base_ids": ["noctule_corp"],
  "embedding": "bge_m3"
}'

# Lote: todas las estrategias sobre la misma pregunta (job asíncrono)
curl -X POST localhost:8000/rag/batch -H 'content-type: application/json' -d '{
  "query": "How many unused vacation days can carry over to the next fiscal year at Noctule Corp?",
  "knowledge_base_ids": ["noctule_corp"],
  "strategies": ["simple", "hybrid_bm25", "hybrid_bm25_rerank", "evidence_judge",
                 "knowledge_graph", "multi_query", "agentic"]
}'
# → 202 {"job_id": "..."}; consulta con GET /rag/batch/{job_id}

# Experimento: cada estrategia contra cada índice (2 × 2 = 4 ejecuciones)
curl -X POST localhost:8000/rag/batch -H 'content-type: application/json' -d '{
  "query": "How many unused vacation days can carry over to the next fiscal year at Noctule Corp?",
  "knowledge_base_ids": ["noctule_corp"],
  "strategies": ["simple", "hybrid_bm25"],
  "index_ids": ["default", "recursive-1000-200"]
}'
# → GET /rag/batch/{job_id} devuelve "runs": [{strategy, index_id, status, result, error}]
```

### Parámetros por estrategia

Cada estrategia tiene su propio bloque de parámetros en `parameters` (en `/rag/execute` y
`/rag/batch`); lo que no envíes toma el valor por defecto, basado en guías publicadas
(RRF k=60, BM25 k1=1.2/b=0.75, pool de rerank de 20, 1 salto en grafo, 4 variantes…).
`GET /rag/strategies/parameters` devuelve el catálogo: tipo, rango, valor por defecto, rango
recomendado y fuentes de cada parámetro. Los antiguos `top_k`, `variant_count` y
`max_iterations` de nivel superior se rechazan con 422.

| Estrategia | Parámetros |
|---|---|
| `simple` | `top_k` |
| `hybrid_bm25` | `top_k`, `retriever_candidate_count`, `rank_fusion_smoothing_constant`, `bm25_term_frequency_saturation`, `bm25_length_normalization` |
| `hybrid_bm25_rerank` | igual que híbrido con `rerank_candidate_count` |
| `evidence_judge` | igual que híbrido con `judge_candidate_count`, `drop_irrelevant_passages` |
| `knowledge_graph` | `top_k`, `seed_chunk_count`, `max_hops`, `neighbor_score_decay` |
| `multi_query` | `top_k`, `variant_count`, `include_original_query`, `retriever_candidate_count`, `rank_fusion_smoothing_constant` |
| `agentic` | `max_iterations`, `search_result_count`, `max_tool_result_characters` |

Cada `RAGResult` incluye `latency_breakdown`: milisegundos por etapa (`query_embedding`,
`vector_search`, `document_fetch`, `lexical_scoring`, `graph_traversal`,
`candidate_ranking`, `query_rewriting`, `reranking`, `agent_reasoning`,
`answer_generation`). `vector_search` es una sola llamada a Chroma que recupera y puntúa
candidatos a la vez, por eso no se separa en «fetch» y «comparación».

Idioma: solo inglés. BM25 filtra las *stopwords* inglesas tanto al indexar como al
consultar; ya no existe el parámetro `language`.

### Índices de chunking

Un índice es la KB completa troceada de una forma concreta y re-embebida en su propia
colección. El índice `default` es el que crea el auto-bootstrap; los demás conviven a su
lado y se eligen por ejecución con `index_id` (`/rag/execute`) o `index_ids` (`/rag/batch`).

| `chunker` | Parámetros (por defecto) |
|---|---|
| `recursive` | `chunk_size` (1000), `chunk_overlap` (200): párrafos, luego líneas, frases y palabras |
| `fixed_size` | `chunk_size` (1000), `chunk_overlap` (200): ventanas de caracteres |
| `sentence` | `sentences_per_chunk` (5), `sentence_overlap` (1) |
| `markdown_headings` | `min_section_characters` (200): una sección por encabezado |
| `semantic` | `breakpoint_percentile` (95), `sentence_buffer_size` (1), `max_chunk_characters` (2000): corta donde cambia el significado entre frases |
| `whole_doc` | sin parámetros |

```bash
# Construir un índice nuevo junto al default (202; se construye en segundo plano)
curl -X POST localhost:8000/knowledge-bases/noctule_corp/indexes \
  -H 'content-type: application/json' \
  -d '{"chunking": {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}}'
# → {"index_id": "recursive-1000-200", "status": "building"}

# Re-trocear el índice default en su lugar
curl -X POST localhost:8000/knowledge-bases/noctule_corp/indexes \
  -H 'content-type: application/json' \
  -d '{"chunking": {"chunker": "semantic"}, "replace_default": true}'

curl localhost:8000/knowledge-bases/noctule_corp/indexes          # estado, chunks, tamaño medio
curl -X DELETE localhost:8000/knowledge-bases/noctule_corp/indexes/recursive-1000-200

# Convertir un índice listo en el default sin re-embeber (204)
curl -X POST localhost:8000/knowledge-bases/noctule_corp/indexes/recursive-1000-200/default
```

Hacer default un índice copia sus vectores a la colección `default`; el default anterior se
conserva como un índice más, con el id de su chunking. Responde 409 si algún índice de la KB
se está construyendo.

El id del índice se deriva de su configuración, así que la misma configuración siempre
apunta al mismo índice. El auto-bootstrap solo re-sincroniza el índice `default` (con la
configuración de chunking que tenga guardada); los demás se reconstruyen a mano.

### Bases de conocimiento (OKF)

Cada subdirectorio de `knowledge_bases/` (configurable con `KNOWLEDGE_BASES_DIRECTORY`) es un bundle OKF:
markdown con frontmatter YAML (`type` obligatorio; recomendados `title`, `description`,
`tags`, `sources`, `verified`, `status`, `stale_after`). Los enlaces markdown entre
conceptos se convierten en aristas del grafo. La ingesta es incremental (hash de
contenido): re-ingerir tras editar solo re-embebe lo cambiado.

### Crear bases de conocimiento desde la UI

El asistente `/knowledge-bases/new` crea una KB por tres caminos:

- **Documentos + clustering local** (`composer=semantic_topic`): segmenta por encabezados y agrupa
  secciones por similitud de embeddings con un modelo local pequeño
  (`AUTHORING_EMBEDDING_MODEL`, por defecto `sentence-transformers/all-MiniLM-L6-v2`; hay que
  descargarlo una vez desde Providers o desde el propio asistente). TF-IDF solo nombra carpetas
  y tags.
- **Documentos + agente** (`composer=agentic`): un LLM (el rol LLM por defecto, o
  `llm_connection_id`/`llm_model`) propone carpetas y escribe títulos, descripciones, tags,
  tipo y enlaces. El cuerpo de cada concepto es el texto convertido original. El borrador
  informa el uso de tokens.
- **Importar un bundle OKF** (`POST /knowledge-bases/{id}/draft/import`): un `.zip` o una carpeta
  (`relative_paths` alineado con `files`). Se descomprime de forma segura, se ignoran los archivos
  que no son Markdown y se valida igual que un borrador. Las KBs importadas (`origin=imported`)
  no aceptan "Add documents": se borran o se importan con otro nombre.

`GET /knowledge-bases/organisers` indica qué organizadores están disponibles y por qué no. Tras
publicar, el asistente elige el chunking y construye el índice por defecto.

`PATCH /knowledge-bases/{id}` con `{"name": "...", "description": "..."}` cambia el nombre y la
descripción de una KB subida o importada (409 para las built-in). El id no cambia nunca, porque
los datasets y los experimentos lo referencian.

### Auto-bootstrap al arrancar

En cada arranque (antes de servir tráfico) el servicio sincroniza todas las KBs de
`KNOWLEDGE_BASES_DIRECTORY` hacia Chroma y Neo4j de forma incremental: solo re-embebe
los chunks cuyo hash de contenido cambió, elimina los huérfanos y guarda el hash de
documento (`content_hash`) como atributo en los nodos `Concept` del grafo.

- Si una KB falla al sincronizarse (stores caídos, error de OpenRouter), el error se
  registra y el servicio arranca igualmente; puedes reintentar con `POST /ingest`.
- KBs cuyo directorio fue borrado del disco se eliminan de Chroma y Neo4j (todas sus
  colecciones, de cualquier modelo de embeddings).
- Cambiar `EMBEDDING_MODEL` no toca las colecciones existentes: cada modelo escribe en su
  propia colección y el auto-bootstrap re-embebe la KB en la nueva.
- Desactívalo con `BOOTSTRAP_ON_STARTUP=false`.

Notas:
- Una colección de Chroma fija su modelo de embeddings en la primera ingesta;
  `?rebuild=true` fuerza la re-ingesta completa de esa colección (nuevo chunker, nuevo
  modelo dentro del mismo digest, etc.).
- `GET /rag/batch/{job_id}` vive en memoria: los trabajos se pierden al reiniciar.
- La herramienta `read_concept` del agente lee el bundle desde disco: la API debe
  ejecutarse donde viva `KNOWLEDGE_BASES_DIRECTORY`.

## Evaluación

Cada respuesta se puntúa, tenga o no respuesta esperada:

- `POST /rag/execute`: se evalúa **en segundo plano** tras responder (sin latencia
  extra) y las puntuaciones se adjuntan a la traza de Langfuse (`trace_id` en la respuesta).
- `POST /rag/batch`: cada `run` incluye `evaluation` (más el acuerdo entre estrategias).
- `POST /evaluations`: ejecuta un dataset con respuestas esperadas contra varias
  estrategias y devuelve un scorecard por estrategia.

**Gates** (si uno falla, la respuesta falla):

| Gate | Qué detecta | Ajuste |
|---|---|---|
| `unsupported_figures` | números, fechas, horas, versiones, ids, código o nombres propios que no aparecen ni en los chunks ni en la pregunta | determinista |
| `hallucination_detector` | fracción de la respuesta marcada por LettuceDetect (`HALLUCINATION_DETECTOR_MODEL`, local, multilingüe) | `EVALUATION_MAXIMUM_HALLUCINATED_FRACTION` |
| `retrieval_answer_mismatch` | respuesta segura con contexto poco relacionado (similitud pregunta–chunk con el mismo modelo de embeddings) | `EVALUATION_MINIMUM_CONTEXT_SIMILARITY` |

**Métricas sin respuesta esperada:** `sentence_support` (solapamiento léxico por frase;
`null` si respuesta y contexto están en idiomas distintos), `citations_outside_context_count`,
`question_context_similarity`, `over_refusal`, `cross_strategy_agreement` (lotes de ≥3
ejecuciones) y, solo en `agentic`, `tool_call_count`, `duplicate_search_count` y
`evidence_path_score` (citas que el agente leyó con `read_concept`).

**Métricas con respuesta esperada** (solo `/evaluations`): `correctness_probability`
(Jev de TypeSafe vía la Decisions API de OpenRouter con `OPENROUTER_API_KEY`;
modelo en `JEV_MODEL`), `token_recall`,
`source_recall`, `mean_reciprocal_rank` y `normalized_discounted_cumulative_gain` contra
`expected_source_paths`.

```bash
curl -X POST localhost:8000/evaluations -H 'content-type: application/json' -d '{
  "dataset_id": "noctule_corp",
  "strategies": ["simple", "hybrid_bm25_rerank", "agentic"],
  "baseline_strategy": "simple"
}'
# → 202 {"job_id": "..."}; GET /evaluations/{job_id} devuelve cases[].runs[].evaluation,
#   scorecards[] (media + IC 95 % bootstrap por métrica, y diferencia pareada contra el
#   baseline) y calibration (gates y señales sin referencia contrastados con Jev)
```

Los datasets viven en `evaluation_datasets/{dataset_id}.json` (`EVALUATION_DATASETS_DIRECTORY`).
`calibration` sirve para fijar los umbrales: muestra cuántas veces cada gate coincide con
Jev y, por señal, el AUROC y el umbral que mejor separa respuestas correctas de incorrectas.

En Langfuse cada traza recibe `evaluation.passed`, `evaluation.gate.<gate>` (1/0) y
`evaluation.<métrica>`. Con Langfuse v4 en modo `events_only` la API de lectura de scores
no está disponible; se ven en la UI o en la tabla `scores` de ClickHouse.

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
| MongoDB | 4.4 | pymongo 4.19 |
| Qdrant | 1.18 | qdrant-client 1.19 (±1 versión menor) |
| Weaviate | 1.27 | weaviate-client v4 |
| Neo4j | 4.4 | protocolo Bolt más antiguo del driver |
| Chroma | 1.0 | API v2 del cliente chromadb 1.x |
| Pinecone | — | servicio gestionado, sin versión de servidor |

## Historial de ejecuciones

Cada ejecución terminada se guarda en la base de datos de la app (SQLite por defecto;
PostgreSQL o MongoDB desde Infrastructure): comparaciones (`POST /rag/batch`),
evaluaciones de dataset (`POST /evaluations`) y ejecuciones sueltas (`POST /rag/execute`),
con sus respuestas, pasajes, traza, latencia, tokens y evaluación.

- Con `builtin:sqlite` el fichero es `./data/rag.sqlite3` (`HISTORY_DATABASE_PATH`); el backend
  lo crea. Los datasets de `evaluation_datasets/` se importan a la base de datos activa al arrancar.
- `GET /history?limit=50&kind=batch|evaluation|single` lista los resúmenes, del más nuevo al
  más antiguo; `GET /history/{execution_id}` devuelve la ejecución completa.
- En la UI, "Execution history" lista lo guardado y abre cualquier comparación en las vistas
  habituales (Overview, Pipelines, Evaluation).

## Tests

```bash
make test-server   # suite del servidor con fakes: sin red, sin OpenRouter, sin Docker
make lint
```

### Validación del formato OKF

El formato de las bases de conocimiento se valida con dos linters incluidos como
dependencias de desarrollo (`okflint`, `okf-schema`; manifiesto en `okf-base.yaml`):

```bash
uv run okf-check   # ejecuta ambos y resume (exit 1 en error)
```

Individualmente:

```bash
uv run okf-schema validate --path knowledge_bases/noctule_corp --strict   # esquema frontmatter
uv run okflint validate                                              # gate de convenciones (exit 1 en error)
```
