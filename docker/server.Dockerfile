FROM python:3.15-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.7@sha256:96f40d3904aad8d0bd010539001d36c8e2188b981e1334471a90c4a1d93bb490 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/opt/venv UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
COPY packages/sdk/pyproject.toml packages/sdk/pyproject.toml
COPY apps/server/pyproject.toml apps/server/pyproject.toml
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-install-workspace --package ragson-server
COPY packages/sdk packages/sdk
COPY apps/server apps/server
RUN --mount=type=cache,target=/root/.cache/uv \
  uv sync --frozen --no-dev --no-editable --package ragson-server
# In this stage, because a delete after the COPY below does not make the image smaller.
COPY docker/prune-server-venv.sh docker/prune-server-venv.sh
RUN sh docker/prune-server-venv.sh /opt/venv

FROM python:3.15-slim@sha256:0f67aa500f18586fe4e9bb124c4431661e28e5254fddab76027fc8b8fc751b8a
# The app never runs pip, and the pip of the base image has known vulnerabilities.
RUN pip uninstall --yes --root-user-action ignore pip
COPY --from=build /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
# The settings read ./data and ./examples/testsets from the working folder.
WORKDIR /app
COPY examples examples
COPY scripts/ensure-examples.sh scripts/ensure-examples.sh
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/ragson-entrypoint
COPY --chmod=755 docker/welcome.sh /usr/local/bin/ragson-welcome
EXPOSE 8000
# One worker: the setup token and every job registry live in the memory of the process.
ENTRYPOINT ["ragson-entrypoint"]
CMD ["sh", "-c", "bash scripts/ensure-examples.sh && exec uvicorn ragson_server.main:app --host 0.0.0.0 --port 8000 --workers 1"]
