#!/usr/bin/env bash
# Prints the compose profiles that the stores selected in .env need, for `make infra-up` and `make up`.
set -euo pipefail

ENV_FILE=.env

value_of() {
	grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"' " || true
}

vector_store=$(value_of VECTOR_STORE_CONNECTION_ID)
# Before Qdrant became the default, an .env without a vector store choice used builtin:chroma.
if [ -z "$vector_store" ] || [[ $vector_store == *chroma* ]]; then
	printf -- '--profile chroma '
fi
if [ -n "$(value_of NEO4J_URI)" ]; then
	printf -- '--profile graph '
fi
