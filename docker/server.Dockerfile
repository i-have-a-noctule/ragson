FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.6.14 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
COPY packages/rag-sdk/pyproject.toml packages/rag-sdk/pyproject.toml
COPY apps/server/pyproject.toml apps/server/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-install-workspace --package rag-server
COPY packages/rag-sdk packages/rag-sdk
COPY apps/server apps/server
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-editable --package rag-server

FROM python:3.12-slim
COPY --from=build /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH" HF_HOME=/app/data/huggingface
# The settings read ./data and ./evaluation_testsets from the working folder.
WORKDIR /app
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=120s --retries=12 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"
# One worker: the setup token and every job registry live in the memory of the process.
CMD ["uvicorn", "rag_server.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
