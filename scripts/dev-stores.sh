#!/usr/bin/env bash
# The stores of `make dev`, which run in Docker while the server runs on this machine.
#   services     prints the compose services to start: the default ones, and the optional ones that
#                .env points at this machine
#   environment  prints the addresses that .env leaves empty
set -euo pipefail

ENV_FILE=.env
LOCAL_ADDRESS='^([a-z]+://)?(localhost|127\.0\.0\.1)([:/]|$)'
DEFAULT_SERVICES='qdrant memgraph postgres-app'
DEFAULT_ENVIRONMENT=(
	VECTOR_STORE_CONNECTION_ID=env:qdrant
	QDRANT_URL=http://localhost:6333
	GRAPH_STORE_CONNECTION_ID=env:memgraph
	MEMGRAPH_URI=bolt://localhost:7687
	DATABASE_CONNECTION_ID=env:postgres
	POSTGRES_DATABASE_URL=postgresql://rag:ragpassword123@localhost:5433/rag
)
# Libraries read these from the environment, not from .env.
LIBRARY_VARIABLES=(HF_HOME HF_TOKEN)
# variable|compose service
OPTIONAL_SERVICES=(
	"CHROMA_HOST|chroma"
	"WEAVIATE_URL|weaviate"
	"ELASTICSEARCH_URL|elasticsearch"
	"OPENSEARCH_URL|opensearch"
	"MILVUS_URL|milvus"
	"FALKORDB_URI|falkordb"
	"DOCLING_SERVE_URL|docling"
)

value_of() {
	grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"' " || true
}

print_services() {
	local optional_service variable service
	printf '%s ' "$DEFAULT_SERVICES"
	for optional_service in "${OPTIONAL_SERVICES[@]}"; do
		IFS='|' read -r variable service <<<"$optional_service"
		[[ $(value_of "$variable") =~ $LOCAL_ADDRESS ]] || continue
		printf '%s ' "$service"
	done
}

print_environment() {
	local assignment variable
	for assignment in "${DEFAULT_ENVIRONMENT[@]}"; do
		[ -n "$(value_of "${assignment%%=*}")" ] || printf '%s ' "$assignment"
	done
	for variable in "${LIBRARY_VARIABLES[@]}"; do
		[ -z "$(value_of "$variable")" ] || printf '%s=%s ' "$variable" "$(value_of "$variable")"
	done
}

case ${1:-} in
services) print_services ;;
environment) print_environment ;;
*)
	echo "usage: $0 services|environment" >&2
	exit 2
	;;
esac
