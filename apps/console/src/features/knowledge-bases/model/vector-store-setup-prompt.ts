/** Copied for a coding agent from the index builder when only one vector store works. */
export const VECTOR_STORE_SETUP_PROMPT = `Add a second vector store to this Ragson project so I can compare indexes across vector databases.
1. Read the vector stores in the infrastructure section of .env.example and ask me which one to add.
2. Set its variables in .env, as .env.example shows.
3. Run make infra-up. It starts the container of each optional store whose variable points at localhost.
4. Check that the service answers, then restart the Ragson server.
5. Tell me to open Storage, where the new connection shows as "From environment".`;
