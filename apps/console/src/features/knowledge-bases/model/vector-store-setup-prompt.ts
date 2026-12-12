/** Copied for a coding agent from the index builder when only one vector store works. */
export const VECTOR_STORE_SETUP_PROMPT = `Add a second local vector store to this Ragson project so I can compare indexes across vector databases.
1. Ask me which one to add: Chroma, Weaviate or pgvector.
2. Start it with its docker compose profile in docker-compose.yml: chroma, weaviate or postgres (docker compose --profile <profile> up -d).
3. Set its variables in .env, as .env.example shows: CHROMA_HOST and CHROMA_PORT for Chroma, WEAVIATE_URL and WEAVIATE_GRPC_PORT for Weaviate, or PGVECTOR_DATABASE_URL for pgvector.
4. Check that the service answers, then restart the Ragson server.
5. Tell me to open Storage, where the new connection shows as "From environment".`;
