#!/usr/bin/env bash
# Reads the optional stores that .env points at this machine, for `make infra-up` and `make up`.
#   profiles   prints their compose profiles
#   addresses  prints their variables with the address they have inside the compose network
set -euo pipefail

ENV_FILE=.env
LOCAL_ADDRESS='^([a-z]+://)?(localhost|127\.0\.0\.1)([:/]|$)'
# variable|compose profile|assignments inside the compose network
OPTIONAL_STORES=(
	"CHROMA_HOST|chroma|CHROMA_HOST=chroma CHROMA_PORT=8000"
	"WEAVIATE_URL|weaviate|WEAVIATE_URL=http://weaviate:8080"
	"ELASTICSEARCH_URL|elasticsearch|ELASTICSEARCH_URL=http://elasticsearch:9200"
	"OPENSEARCH_URL|opensearch|OPENSEARCH_URL=http://opensearch:9200"
	"MILVUS_URL|milvus|MILVUS_URL=http://milvus:19530"
	"FALKORDB_URI|falkordb|FALKORDB_URI=falkor://falkordb:6379"
)

value_of() {
	grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "\"' " || true
}

for store in "${OPTIONAL_STORES[@]}"; do
	IFS='|' read -r variable profile assignments <<<"$store"
	[[ $(value_of "$variable") =~ $LOCAL_ADDRESS ]] || continue
	case $1 in
	profiles) printf -- '--profile %s ' "$profile" ;;
	addresses) printf '%s ' "$assignments" ;;
	esac
done
