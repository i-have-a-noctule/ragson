<p align="center">
  <img src=".github/assets/banner-catalogue.webp" alt="Todas las formas de construir un RAG, en un solo banco de pruebas. Libros negros flotan sobre un pedestal de mármol." width="100%">
</p>

<p align="center">
  <a href="https://github.com/i-have-a-noctule/ragson/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/i-have-a-noctule/ragson/ci.yml?branch=develop&style=flat-square&label=CI&color=b6abff" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-b6abff?style=flat-square" alt="Licencia: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/runs%20with-Docker-b6abff?style=flat-square" alt="Funciona con Docker">
  <img src="https://img.shields.io/badge/MCP-ready-b6abff?style=flat-square" alt="Listo para MCP">
</p>

<p align="center">
  <a href="https://ragson.dev"><b>Sitio web</b></a> ·
  <a href="#inicio-rápido"><b>Inicio rápido</b></a> ·
  <a href="https://github.com/i-have-a-noctule/ragson/discussions"><b>Discussions</b></a> ·
  <a href="README.md"><b>English</b></a>
</p>

**Ragson compara pipelines RAG con tus propios documentos.** Elige entre las piezas de abajo, ejecútalas con las mismas preguntas y obtén un solo veredicto sobre calidad, velocidad y costo.

<table>
  <tr>
    <td width="33%" valign="top"><img src=".github/assets/card-architectures.webp" alt="Bloques de mármol que encajan entre sí" width="100%"><h3>Arquitecturas</h3>Simple, híbrida BM25, híbrida con rerank, juez de evidencia, grafo de conocimiento, grafo de entidades y agéntica.</td>
    <td width="33%" valign="top"><img src=".github/assets/card-enrichment.webp" alt="Un prisma que divide un rayo en varios" width="100%"><h3>Enriquecimiento de la consulta</h3>Enrutamiento, reescritura, descomposición, expansión y respuesta hipotética.</td>
    <td width="33%" valign="top"><img src=".github/assets/card-index.webp" alt="Una columna de discos de piedra con distintas texturas" width="100%"><h3>Índices</h3>Estrategias de fragmentación, pasajes padre, recuperación contextual, late chunking y seis formas de leer un archivo.</td>
  </tr>
  <tr>
    <td valign="top"><img src=".github/assets/card-retrieval.webp" alt="Una esfera cubierta de puntos" width="100%"><h3>Vectores</h3>Tu modelo de embeddings, vectores más cortos y formatos int8 o binario, en diez almacenes vectoriales.</td>
    <td valign="top"><img src=".github/assets/card-rerank.webp" alt="Losas que flotan, con la de arriba iluminada" width="100%"><h3>Rerankers</h3>Cross-encoders locales, Cohere, Voyage AI, Jina AI o un modelo de decisión.</td>
    <td valign="top"><img src=".github/assets/card-judge.webp" alt="Un micrómetro sobre un pedestal" width="100%"><h3>Métricas</h3>Un mismo juez para todas las respuestas, métricas de recuperación y las métricas que escribes tú.</td>
  </tr>
</table>

## Inicio rápido

Necesitas [Docker](https://docs.docker.com/get-docker/) con Compose 2.30 o posterior, y un proveedor de modelos: una clave de API, como OpenRouter u OpenAI, o [tu suscripción de ChatGPT](#preguntas-frecuentes) con modelos de embeddings locales. Funciona en Windows, macOS y Linux.

```bash
git clone https://github.com/i-have-a-noctule/ragson.git
cd ragson
cp .env.example .env
docker compose up
```

1. Abre el enlace de configuración que imprime la terminal y crea tu cuenta de administrador.
2. Conecta tu agente de código, u omite ese paso.
3. Agrega tu proveedor de modelos en la pantalla **Models**.

La próxima vez, abre **http://localhost:8080**.

> [!TIP]
> ¿No tienes documentos a mano? Ragson trae el manual de una empresa de ejemplo y 40 preguntas de prueba. Construye su índice y ejecuta tu primera comparación.

<p align="center">
  <img src=".github/assets/results.webp" alt="El resultado de un experimento: un ranking de cuatro pipelines, una matriz de victorias uno contra uno, y la latencia y el costo de cada pipeline por etapa." width="100%">
  <br><sub>Un experimento: 4 pipelines, 40 preguntas. Datos de ejemplo.</sub>
</p>

## Cómo se puntúan las respuestas

Un mismo juez puntúa todos los pipelines, así la comparación es justa.

| Juez, una llamada al modelo por respuesta | Métricas sin llamada a un proveedor |
|---|---|
| Corrección, completitud, fidelidad, relevancia | Source recall, hit rate@k, precision@k, MRR, nDCG, ROUGE-L, cifras sin respaldo, caracteres alucinados (modelo local) |

También puedes escribir tu propia métrica con palabras simples y probarla antes de usarla.

## Úsalo desde un agente de código

Ragson incluye un servidor MCP. Tu agente puede agregar documentos, construir índices, ejecutar experimentos y leer el veredicto.

```bash
claude mcp add --scope user --transport http ragson http://localhost:8765/mcp
```

La pantalla **MCP** tiene los pasos para Codex, Gemini CLI, Cursor, GitHub Copilot y otros clientes.

## Benchmarks públicos, listos para instalar

Instala un benchmark público desde la pantalla **Knowledge bases**, con sus documentos y sus preguntas.

| Benchmark | Documentos | Preguntas | Qué pone a prueba |
|---|---|---|---|
| [MultiHop-RAG](https://arxiv.org/abs/2401.15391) | 609 artículos de noticias | 2.556 | Respuestas que necesitan dos o más artículos |
| [FRAMES](https://arxiv.org/abs/2409.12941) | 2.461 artículos de Wikipedia | 824 | Hechos, números y fechas de varias páginas |

## Funciona con lo que ya usas

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/works-with-dark.webp">
    <img src=".github/assets/works-with-light.webp" alt="OpenRouter, OpenAI, Anthropic, Gemini, Azure OpenAI, Bedrock, Mistral, Cohere, Groq, Ollama, Voyage AI, Hugging Face, Qdrant, pgvector, Chroma, Weaviate, Pinecone, Milvus, Elasticsearch, OpenSearch, LanceDB, Neo4j, Memgraph y FalkorDB." width="100%">
  </picture>
</p>

También tu suscripción de ChatGPT, OpenCode Go u Ollama Cloud, Vertex AI, xAI, DeepSeek, Cerebras, Together AI, Fireworks AI, Jina AI, S3 Vectors y cualquier endpoint compatible con OpenAI.

## Tus datos, en tu máquina

<p align="center">
  <img src=".github/assets/local.webp" alt="Un rack de servidores y una nube de cristal, unidos por una línea fina." width="100%">
</p>

| Se queda en tu máquina | Va a los servicios que conectas |
|---|---|
| Tus archivos, índices, conjuntos de prueba y resultados | El texto y las preguntas que tus modelos necesitan para generar embeddings, responder y juzgar |
| Tus claves de API guardadas | Las páginas que envías a un parser de documentos alojado |
| | Tus índices, si eliges un almacén en la nube como Pinecone |

Todos los puertos se abren solo en `127.0.0.1`. Para que las llamadas a modelos también sean locales, usa Ollama para las respuestas, modelos de embeddings y rerankers locales, y un servidor compatible con OpenAI en tu máquina para el juez.

## ¿Ragson es para ti?

**Sí, si** estás eligiendo cómo construir un RAG, o quieres evidencia antes de cambiar el que tienes.

**No, si** necesitas un RAG que atienda a tus usuarios en producción. Ragson encuentra la mejor configuración. Tú la construyes en tu propia app.

**Todavía no, si** necesitas cuentas para un equipo. Ragson es una herramienta local para una persona.

## Preguntas frecuentes

<details>
<summary><b>¿Tengo que escribir código?</b></summary>
<br>
No. Haces todo en la consola, o se lo pides a tu agente de código.
</details>

<details>
<summary><b>¿Necesito preguntas de prueba?</b></summary>
<br>
Sí, pero Ragson puede escribirlas a partir de tus documentos. Léelas antes de confiar en ellas.
</details>

<details>
<summary><b>¿Puedo usar modelos locales?</b></summary>
<br>
Sí. Conecta Ollama o cualquier endpoint compatible con OpenAI. Los modelos de embeddings y los rerankers locales no necesitan clave. Ollama no puede ejecutar el juez, así que el juez necesita otro proveedor.
</details>

<details>
<summary><b>¿Puedo usar mi suscripción de ChatGPT en lugar de pagar una clave de API?</b></summary>
<br>
Sí. Inicia sesión con tu propia cuenta de ChatGPT, y tu suscripción escribe las respuestas y los conjuntos de prueba, así que pruebas tus pipelines de RAG sin una factura extra de API por ellos. En Models, elige Add connection y luego ChatGPT subscription.
<br><br>
No cubre los embeddings, los rerankers ni el juez. Los modelos de embeddings y los rerankers locales son gratis y no necesitan clave. El juez necesita una clave de API o tu propio servidor, o puedes apagarlo y comparar con las demás comprobaciones.
<br><br>
Las suscripciones de OpenCode Go y Ollama Cloud también funcionan, con su clave de API, y las dos pueden ejecutar el juez. OpenCode creó Go para agentes de programación, y [puede limitar tu plan si lo usas para otra cosa](https://opencode.ai/docs/console/go/).
<br><br>
OpenAI decide qué cuentas pueden usar ChatGPT aquí, y se aplican sus límites. Un experimento que llega al límite se detiene, y puedes reanudarlo más tarde. Inicia sesión desde una consola en tu propio equipo.
</details>

<details>
<summary><b>¿Puedo exponerlo en internet?</b></summary>
<br>
No. Ragson es una herramienta local para una persona. Lee <a href="SECURITY.md">SECURITY.md</a>.
</details>

<details>
<summary><b>¿Puedo usarlo en el trabajo?</b></summary>
<br>
Sí. La AGPL te permite usarlo dentro de una empresa. Si modificas Ragson y dejas que otras personas lo usen a través de una red, debes ofrecerles tus cambios.
</details>

## Dentro del repositorio

| Ruta | Qué es |
|---|---|
| [`packages/sdk`](packages/sdk) | Las piezas del RAG: chunkers, retrievers, rerankers, estrategias, métricas |
| [`apps/server`](apps/server) | El servidor FastAPI que ejecuta los experimentos |
| [`apps/console`](apps/console) | La consola web, en React |
| [`apps/cli`](apps/cli) | La línea de comandos y el servidor MCP |
| [`apps/site`](apps/site) | El sitio web y la documentación |

Para ejecutarlo desde el código, sigue [`CONTRIBUTING.md`](CONTRIBUTING.md) (en inglés).

## Contribuir

Las preguntas e ideas van en [Discussions](https://github.com/i-have-a-noctule/ragson/discussions). Los issues y pull requests son bienvenidos: lee primero [`CONTRIBUTING.md`](CONTRIBUTING.md). Reporta los problemas de seguridad como indica [`SECURITY.md`](SECURITY.md).

## Licencia

Ragson es software libre bajo la [GNU AGPL v3.0](LICENSE).

<p align="center">
  <img src=".github/assets/closing.webp" alt="Un bombín cuelga de un gancho en una pared de mármol negro." width="100%">
</p>
