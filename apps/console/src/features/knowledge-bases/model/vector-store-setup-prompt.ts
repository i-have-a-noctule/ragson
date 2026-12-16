/** Copied for a coding agent from the index builder when only one vector store works. */
export const VECTOR_STORE_SETUP_PROMPT = `Add a second vector store to this Ragson project so I can compare indexes across vector databases.
1. Read groups 3 and 4 of .env.example and ask me which vector store to add.
2. Copy .env.example to .env if .env is missing, then fill COMPOSE_PROFILES and the address of the store in .env, as group 3 shows.
3. Run docker compose up -d --wait. It starts the store and restarts the Ragson server.
4. Check that docker compose ps shows the store and the server as healthy.
5. Tell me to open Storage, where the new connection shows as "From environment".`;
