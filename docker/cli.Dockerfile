FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76 AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.7@sha256:96f40d3904aad8d0bd010539001d36c8e2188b981e1334471a90c4a1d93bb490 /uv /bin/uv
ENV UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY apps/cli/pyproject.toml apps/cli/uv.lock apps/cli/.python-version ./
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-install-project
COPY apps/cli/README.md ./
COPY apps/cli/src src
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-editable

FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76
# The app never runs pip, and the pip of the base image has known vulnerabilities.
RUN pip uninstall --yes --root-user-action ignore pip
COPY --from=build /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH" RAGSON_MCP_HOST=0.0.0.0
WORKDIR /app
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/ragson-entrypoint
EXPOSE 8765
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=6 \
  CMD python -c "import socket; socket.create_connection(('127.0.0.1', 8765), timeout=3).close()"
ENTRYPOINT ["ragson-entrypoint"]
CMD ["ragson", "mcp"]
