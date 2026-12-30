# Build an index

An index splits the documents of a published knowledge base into chunks and embeds them. A contender of an experiment searches one ready index, with the embedding model it was built with and in the vector store that holds it.

1. Call `get_knowledge_base(knowledge_base_id=...)`. Check that the knowledge base is published, and read the indexes it already has.
2. Read the choices with `get_status(catalog=["index_options"])`: the chunkers with their parameters, the document parsers, the vector sizes and formats.
3. Ask the open decisions with your question tool: the chunking (the chunker and its main parameter), the embedding model and the vector store. A choice the user already made in the console is a fact: confirm it. An OKF bundle cuts well on its Markdown headings (`{"chunker": "markdown_headings"}`).
4. Show the user a few chunks of the chosen chunking with `preview_chunking(knowledge_base_id=..., chunking=...)`. Change the chunking until the user agrees.
5. Call `build_index(knowledge_base_id=..., chunking=...)`, with `embedding`, `vector_store_connection_id` and `options` only when they differ from the defaults. If it returned a job that is not finished, read it with `get_knowledge_base(knowledge_base_id=...)` until the status of its index is `ready`. If that index also has an `error`, the rebuild failed and the old index still answers.
6. Give the user the knowledge base URL. The index is ready for a contender of `create_experiment`: copy its `index_id` and `vector_store_connection_id`.

Build one index per chunking you want to compare. Delete an index you no longer need with `delete` (kind `indexes`) after the user confirms, using its `delete_id`.
