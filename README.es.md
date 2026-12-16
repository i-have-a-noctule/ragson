<p align="center">
  <img src=".github/assets/banner.webp" alt="Ragson: compara pipelines RAG sobre tus documentos. Dos contendientes, Agentic con 78% y Hybrid BM25 + rerank con 81%." width="100%">
</p>

<p align="center">
  <a href="https://github.com/i-have-a-noctule/ragson/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/i-have-a-noctule/ragson/ci.yml?branch=develop&style=flat-square&label=CI&color=b6abff" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-b6abff?style=flat-square" alt="Licencia: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/python-3.12%2B-b6abff?style=flat-square" alt="Python 3.12+">
  <img src="https://img.shields.io/badge/runs%20with-Docker-b6abff?style=flat-square" alt="Funciona con Docker">
  <img src="https://img.shields.io/badge/MCP-ready-b6abff?style=flat-square" alt="Listo para MCP">
</p>

<p align="center">
  <a href="#inicio-rápido">Inicio rápido</a> ·
  <a href="#cómo-funciona">Cómo funciona</a> ·
  <a href="#qué-puedes-comparar">Qué puedes comparar</a> ·
  <a href="#úsalo-desde-un-agente-de-código">MCP</a> ·
  <a href="#desarrollo">Desarrollo</a>
</p>

[English](README.md) · Español

---

**Ragson te dice qué pipeline RAG funciona mejor con tus propios documentos, y por qué.**

Le das tus documentos y un conjunto de preguntas de prueba. Eliges dos o más pipelines (los llamamos *contendientes*). Ragson ejecuta cada contendiente con las mismas preguntas, puntúa cada respuesta con el mismo juez y te da un veredicto:

- **Qué contendiente responde mejor**, y por cuánto supera a tu línea base.
- **Cuánto tarda cada etapa**: recuperación, rerank, turnos del agente, respuesta.
- **Cuánto cuesta**, por contendiente, antes y después de ejecutarlo.
- **Por qué falló un caso**: la etapa, el pasaje que faltó y la razón.

Sin hojas de cálculo, sin notebooks, sin adivinar. Funciona en tu máquina, y tus documentos y claves se quedan ahí.

<p align="center">
  <img src=".github/assets/results.webp" alt="El resultado de un experimento: un veredicto que ordena cuatro contendientes por respuestas correctas, una matriz de victorias uno contra uno, y la latencia y el costo de cada contendiente por etapa." width="100%">
  <br><sub>El resultado de un experimento: 4 contendientes, 40 preguntas de prueba. <i>Datos de ejemplo.</i></sub>
</p>

## Inicio rápido

Necesitas [Docker](https://docs.docker.com/get-docker/), `make` y una clave de API de un proveedor de modelos ([OpenRouter](https://openrouter.ai) es el predeterminado).

1. Descarga el código y crea tu archivo de configuración:

   ```bash
   git clone https://github.com/i-have-a-noctule/ragson.git
   cd ragson
   cp .env.example .env
   ```

2. Pon la clave de tu proveedor en `.env`: `OPENROUTER_API_KEY=...`
3. Inicia Ragson. Esto construye la app, inicia los almacenes en Docker y espera a que todo responda:

   ```bash
   make up
   ```

4. Abre el enlace de configuración que `make up` imprime al final y elige un usuario y una contraseña. Eso crea la cuenta de administrador e inicia tu sesión. La próxima vez, abre **http://localhost:8080**.

También puedes agregar o cambiar proveedores de modelos más tarde en la consola, en la pantalla **Models**.

> [!TIP]
> `make down` detiene los contenedores y conserva tus datos. `make logs` muestra la salida del servidor.

## Tu primer experimento

La consola te guía en cada paso. Un paso pendiente aparece en la barra lateral, en **Get started**.

| Paso | Dónde | Qué haces |
|---|---|---|
| 1. Agrega documentos | **Knowledge bases** → New knowledge base | Sube PDF, archivos de Office, Markdown, hojas de cálculo o imágenes. Ragson los lee, los organiza y construye un primer índice. |
| 2. Prepara preguntas de prueba | **Testsets** → New testset | Escribe tus preguntas con las respuestas esperadas, importa un archivo o deja que un modelo las genere desde tus documentos. |
| 3. Elige los contendientes | **Experiments** → New experiment | Parte de una línea base y agrega contendientes. Cambia una cosa por contendiente, o recorre varios valores de un ajuste. |
| 4. Lee el veredicto | El experimento | Overview muestra al ganador. Las otras pestañas muestran la evidencia: marcador, latencia, categorías y cada pregunta. |

## Cómo funciona

<p align="center">
  <img src=".github/assets/pipeline.webp" alt="Las nueve etapas: documentos, fragmentar e indexar, enriquecer la consulta, recuperar, rerank, responder, juzgar, auditar, veredicto." width="100%">
</p>

Cada contendiente es un pipeline hecho de estas etapas. Ragson ejecuta todos los contendientes con el mismo conjunto de prueba y registra cada etapa, así que cada diferencia en el resultado tiene una causa que puedes ver.

<p align="center">
  <img src=".github/assets/builder.webp" alt="La pantalla New experiment: cuatro contendientes, el pipeline del contendiente abierto etapa por etapa y la estimación de unas 480 llamadas a modelos antes de empezar." width="100%">
  <br><sub>Cada contendiente dice qué cambia. Antes de empezar, Ragson muestra cuántas llamadas a modelos hará la ejecución. <i>Datos de ejemplo.</i></sub>
</p>

## Qué puedes comparar

| Comparación | Ejemplo |
|---|---|
| **Arquitecturas** | Búsqueda vectorial simple, híbrida BM25, híbrida con rerank, juez de evidencia, grafo de conocimiento, agéntica |
| **Enriquecimiento de la consulta** | Enrutamiento a carpetas raíz, reescritura, descomposición, expansión, respuesta hipotética: cada una activada o no |
| **Ajustes** | Fragmentación e índice, número de candidatos, `top_k`, puntaje mínimo de similitud, prompt de respuesta |
| **Modelos** | Modelo de embeddings, reranker, modelo de respuesta, por contendiente |
| **Un ajuste a la vez** | Un barrido: una línea base y un parámetro que cambia entre ejecuciones (por ejemplo `top_k` de 3 a 10) |

### Cómo se puntúan las respuestas

Cada respuesta recibe dos tipos de puntaje. Un solo modelo juez puntúa a todos los contendientes, así la comparación es justa.

| Juez (una llamada al modelo por respuesta) | Deterministas (sin llamada al modelo) |
|---|---|
| Corrección, completitud, fidelidad a los pasajes, relevancia | Source recall, hit rate@k, precision@k, MRR, nDCG, ROUGE-L, cifras sin respaldo, caracteres alucinados (modelo local LettuceDetect) |

<table>
  <tr>
    <td width="50%"><img src=".github/assets/judge.webp" alt="Una respuesta juzgada: corrección 97%, completitud 84%, source recall 100%, MRR 50%, nDCG 81%, cifras sin respaldo 0."></td>
    <td width="50%"><img src=".github/assets/failed.webp" alt="Por qué falló un caso: la fuente esperada quedó en el puesto 14, bajo top_k 5, así que el modelo de respuesta nunca la leyó."></td>
  </tr>
  <tr>
    <td><sub>Cada respuesta muestra sus puntajes del juez y sus métricas de recuperación.</sub></td>
    <td><sub>Un caso fallido nombra la etapa y la causa. Abres la auditoría de esa respuesta para ver cada pasaje.</sub></td>
  </tr>
</table>

## Funciona con lo que ya usas

- **Proveedores de modelos:** OpenRouter, OpenAI, Anthropic, Google AI Studio, Vertex AI, Azure OpenAI, Azure AI Foundry, AWS Bedrock, Mistral, Groq, Cerebras, xAI, DeepSeek, Together AI, Fireworks AI, Cohere, Jina AI, Voyage AI, Ollama, cualquier endpoint compatible con OpenAI o Anthropic, y modelos locales (sentence-transformers).
- **Almacenes vectoriales:** Qdrant (predeterminado), Chroma, pgvector, Weaviate, Pinecone.
- **Almacenes de grafos:** Memgraph (predeterminado), Neo4j.
- **BM25:** SQLite FTS5, incluido.
- **Base de datos de la app:** PostgreSQL en Docker, SQLite sin Docker.

## Úsalo desde un agente de código

Ragson incluye un servidor MCP, así un agente de código puede crear bases de conocimiento, ejecutar experimentos y leer el veredicto por ti. Con `make up`, el servidor escucha en el puerto 8765:

```bash
claude mcp add --transport http ragson http://localhost:8765/mcp
```

La pantalla **MCP** de la consola muestra los pasos para otros clientes, las herramientas y los agentes conectados.

## Desarrollo

Ejecuta el servidor y la consola en tu máquina, con solo los almacenes en Docker. Necesitas Python 3.12+, [uv](https://docs.astral.sh/uv/), Node 22.12+, pnpm 10 y Docker.

```bash
cp .env.example .env
cp apps/console/.env.example apps/console/.env
make install      # uv sync + pnpm install
make infra-up     # Qdrant, Memgraph y PostgreSQL en Docker
make dev          # API en :8000, consola en :5174
```

En el primer inicio, la terminal imprime un enlace de configuración de un solo uso. Ábrelo y elige un usuario y una contraseña. La [guía de la cuenta de administrador](apps/site/src/content/docs/running-locally/admin-account.md) (en inglés) explica el enlace, el inicio de sesión, una contraseña olvidada y dónde se guardan las claves.

| Comando | Qué hace |
|---|---|
| `make test` | Todas las pruebas de Python (`make test-sdk`, `make test-server` para un paquete) |
| `make lint` | ruff, ruff format, pyright e import-linter |
| `make format` | Corrige el lint y formatea el código Python |
| `make build-web` | Build de producción de la consola |
| `make check` | Lint, pruebas y build de la consola: ejecútalo antes de un pull request |
| `make admin-reset-password` | Define una nueva contraseña de administrador y cierra todas las sesiones |

### Estructura del proyecto

| Ruta | Qué es |
|---|---|
| [`packages/sdk`](packages/sdk) | `ragson_sdk`: las primitivas RAG abiertas (fragmentadores, recuperadores, rerankers, almacenes, modelos, estrategias, evaluación) y fakes de prueba. No tiene framework web. |
| [`apps/server`](apps/server) | `ragson_server`: la API FastAPI que ejecuta y puntúa los experimentos |
| [`apps/console`](apps/console) | La consola (Vite, React, TanStack Router y Query) |
| [`apps/cli`](apps/cli) | El CLI `ragson` y el servidor MCP |
| [`apps/site`](apps/site) | La página pública y la documentación (Astro, Starlight) |
| [`examples`](examples) | La base de conocimiento de demostración y su testset |

## Contribuir

Los issues y pull requests son bienvenidos. Lee primero [`CONTRIBUTING.md`](CONTRIBUTING.md) (en inglés): explica la instalación, las reglas y las verificaciones. Reporta los problemas de seguridad como indica [`SECURITY.md`](SECURITY.md) y sigue el [código de conducta](CODE_OF_CONDUCT.md). Los cambios de cada versión están en [`CHANGELOG.md`](CHANGELOG.md).

## Licencia

Ragson es software libre bajo la [GNU Affero General Public License v3.0](LICENSE).
