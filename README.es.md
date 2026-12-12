[English](README.md) · Español

# rag-architectures

Monorepo para ejecutar y **comparar arquitecturas RAG** sobre bases de conocimiento OKF.

## Propósito

El propósito central del proyecto es que el usuario compare, de la forma más fácil posible,
distintas configuraciones de pipelines RAG sobre el mismo testset. Comparar incluye:

- **Arquitecturas distintas** entre sí: simple, híbrida BM25, híbrida con rerank, evidence judge,
  grafo de conocimiento y agéntica, cada una con técnicas opcionales de enriquecimiento de la
  consulta.
- **La misma arquitectura con otra configuración**: otra forma de trocear el conocimiento
  (chunking e índice), otro número de candidatos, otro número de pasajes que llegan al agente,
  otro umbral mínimo de similitud para que un pasaje se envíe al modelo, otros modelos.
- **Un solo cambio por vez**: el usuario fija una configuración base y varía un único parámetro
  (por ejemplo `top_k` de 3 a 10) para ver su efecto aislado.

Cada comparación debe responder, sin trabajo manual: qué configuración es mejor y en qué métricas
(recall, precisión del contexto, groundedness, corrección, alucinación), cuánto tarda cada etapa
del pipeline (embedding, búsqueda, ranking, pasos LLM, respuesta), cuánto cuesta, y por qué un
caso falló o tardó. La primera sección de la consola, **Experiments**, es el
núcleo del producto: toda decisión de UI se mide contra lo fácil que hace esta comparación.

| Ruta | Paquete | Qué es |
|---|---|---|
| `packages/rag-sdk` | `rag-sdk` (`rag_sdk`) | SDK open source: primitivas RAG intercambiables (retrievers, rerankers, chunkers, stores, modelos, estrategias, evaluación) y fakes para tests en `rag_sdk.testing` |
| `apps/server` | `rag-server` (`rag_server`) | API FastAPI que ejecuta y evalúa estrategias sobre el SDK — ver [apps/server/README.md](apps/server/README.md) |
| `apps/web-frontend-ui` | `web-frontend-ui` | UI Vite + TanStack Router/Query para comparar estrategias; en desarrollo hace de proxy de `/api` hacia el servidor |

Python se gestiona con un workspace de **uv** (`pyproject.toml` raíz) y JavaScript con un
workspace de **pnpm** (`pnpm-workspace.yaml`). La infraestructura local (stores)
está en `docker-compose.yml`; `.env`, `data/` y `evaluation_testsets/` viven en la raíz
porque el servidor se ejecuta desde aquí.

## Puesta en marcha

Requisitos: Python 3.12+, uv, Node 22.12+, pnpm 10, Docker.

```bash
cp .env.example .env                 # OPENROUTER_API_KEY
cp apps/web-frontend-ui/.env.example apps/web-frontend-ui/.env
make install                         # uv sync + pnpm install
make infra-up                        # Qdrant + Memgraph + PostgreSQL
make dev                             # backend :8000 + frontend :5174 en una terminal
```

Para levantarlos por separado: `make dev-server` (http://localhost:8000) y `make dev-web` (http://localhost:5174).

## Primer acceso y cuenta de administrador

La consola y la API piden una sesión de administrador. Solo `/health` y `/auth/*` son públicas.
Hay una sola cuenta de administrador.

### Crear el primer usuario

1. Arranca el proyecto con `make dev` (o `make dev-server` y `make dev-web`).
2. Si todavía no hay administrador, el servidor imprime en su terminal un bloque como este:

   ```text
   ════════════════════════════════════════════════════════════════
    Ragson has no admin yet.
    Open http://localhost:5174/setup and enter this setup token:

        7c1e0b9a4f2d4e61a3b8c5d7e9f01234

    The token works once. A restart prints a new one.
   ════════════════════════════════════════════════════════════════
   ```

3. Abre http://localhost:5174. La consola te lleva a `/setup`.
4. Pega el token, elige un usuario y una contraseña, y pulsa **Create admin account**:
   - Usuario: de 3 a 64 letras, dígitos, puntos, guiones o guiones bajos.
   - Contraseña: de 12 a 72 caracteres (72 bytes en UTF-8; una letra con tilde cuenta como dos).
5. La consola crea el administrador, inicia la sesión y abre **Experiments**.

Sobre el token de configuración:

- Sirve una sola vez y vive solo en la memoria del proceso; nunca se escribe en disco ni en los
  logs. Después de crear el administrador deja de funcionar.
- Cada reinicio del servidor, y cada recarga de `--reload` al guardar código, imprime un token
  nuevo y anula el anterior. Si `/setup` dice "Wrong setup token", copia el último bloque de la
  terminal.
- Usa un solo worker de uvicorn (sin `--workers`) hasta crear el administrador: cada worker
  imprime su propio token.

### Iniciar y cerrar sesión

- `/sign-in` pide el usuario y la contraseña. La sesión es una cookie HttpOnly válida 7 días que
  el servidor renueva mientras usas la consola. Si una sesión caduca, la consola vuelve a
  `/sign-in` y, tras entrar, te devuelve a la pantalla donde estabas.
- La fila de la cuenta está al pie de la barra lateral (inicial, usuario y ⋮). Su menú tiene:
  - **Change password**: abre `/account/password`. Este navegador sigue con la sesión abierta y
    los demás navegadores la pierden.
  - **Sign out**: cierra la sesión en todos los navegadores.

### Contraseña olvidada

Ejecuta desde la raíz del repositorio:

```bash
make admin-reset-password
```

El comando pide la contraseña nueva dos veces (sin mostrarla), la guarda y cierra la sesión en
todos los navegadores. No hace falta reiniciar el servidor. Nunca pases la contraseña como
argumento ni como variable de entorno.

### Dónde se guarda

| Archivo | Contenido |
|---|---|
| `data/providers.sqlite3` | Tabla `admin_account`: usuario, hash bcrypt de la contraseña y versión de sesión |
| `data/auth/session-signing.key` | Clave que firma las cookies de sesión (se crea en el primer arranque, modo 0600) |
| `data/auth/secrets-master.key` | Clave que cifra los secretos guardados desde la UI, si `PROVIDER_SECRETS_MASTER_KEYS` está vacío |

Haz copia de `data/providers.sqlite3` y `data/auth/` juntos. Si borras `session-signing.key`,
todas las sesiones se cierran. Si borras `secrets-master.key` sin tener
`PROVIDER_SECRETS_MASTER_KEYS`, los secretos guardados desde la UI ya no se pueden leer.

### Scripts y variables opcionales

- Para llamar a la API desde un script, define `ADMIN_API_TOKEN` en `.env` y envía
  `Authorization: Bearer <token>`. El proxy de Vite ya no añade ningún token.

  ```bash
  curl -H "Authorization: Bearer $ADMIN_API_TOKEN" http://localhost:8000/experiments
  ```

- `SESSION_SIGNING_KEY` sustituye al archivo `session-signing.key`.
- `SESSION_LIFETIME_DAYS` cambia la duración de la sesión recordada (7 por defecto).
- `SESSION_UNREMEMBERED_HOURS` cambia la duración de la sesión sin "Recordar este dispositivo"
  (24 por defecto, de 1 a 168). Esa sesión vive en una cookie de navegador y no se renueva.
- `TRUSTED_ORIGINS` (lista JSON) añade orígenes aceptados para escrituras cuando el navegador no
  envía `Sec-Fetch-Site`. Por defecto: `http://localhost:5174` y `http://127.0.0.1:5174`.
- `AUTH_DIRECTORY` cambia la carpeta de las claves (`./data/auth` por defecto).

## Comandos

| Comando | Qué hace |
|---|---|
| `make admin-reset-password` | pide una contraseña nueva para el administrador y cierra todas las sesiones |
| `make test` / `make test-sdk` / `make test-server` | pytest de todo, solo del SDK o solo del servidor |
| `make lint` | ruff, ruff format --check, pyright e import-linter |
| `make format` | ruff --fix + ruff format |
| `make build-web` | build de producción del frontend |
| `make check-prompt` | comprueba que el prompt de respuesta del frontend coincide con el del SDK |
| `make check` | lint + tests + build del frontend |

## Licencia

Ragson se distribuye bajo la GNU Affero General Public License v3.0. Consulta [LICENSE](LICENSE).
