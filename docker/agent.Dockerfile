FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.6.14 /uv /bin/uv
ENV UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY apps/agent-interface/pyproject.toml apps/agent-interface/uv.lock apps/agent-interface/.python-version ./
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-install-project
COPY apps/agent-interface/src src
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-editable

FROM python:3.12-slim
COPY --from=build /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH" RAGSON_MCP_HOST=0.0.0.0
WORKDIR /app
EXPOSE 8765
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD python -c "import socket; socket.create_connection(('127.0.0.1', 8765), timeout=3).close()"
CMD ["ragson", "mcp"]
