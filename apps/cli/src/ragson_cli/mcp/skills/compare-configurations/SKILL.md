---
name: compare-configurations
description: Compare RAG configurations on one testset in Ragson, from a running app to a verdict. Use when the user wants to know which architecture, index, query enrichment or setting answers best, and at what latency and cost.
---

# Compare configurations

A comparison is an experiment: contenders that answer the same testset cases, judged by one model. Change one thing per contender, so each difference has one cause.

1. Call `get_status`. If `setup_required` is true or a model role has no default, give the user the URL in `next_steps` and stop: models and stores are set in the console.
2. Pick the knowledge base with `get_knowledge_base` (no id lists them). If none fits, follow the `build-knowledge-base` skill.
3. Read the knowledge base with `get_knowledge_base(knowledge_base_id=...)`. Each contender searches one ready index, with the embedding model and in the vector store it was built with. If an index you need is missing, call `build_index` and wait for it with `get_knowledge_base(knowledge_base_id=...)`. Offer the `entity_graph` strategy only for an index whose `entity_graph.status` is `ready`; the server refuses any other. If the user wants it and the graph is missing or `out_of_date`, follow the `build-entity-graph` skill first.
4. Pick a testset with `get_testset(knowledge_base_id=...)`. If none can run, follow the `make-testset` skill.
5. Read the options with `get_status(catalog=["architectures", "query_enrichment"])`: `architectures` for the strategies and their parameters, `query_enrichment` for the techniques. Try one question with `ask_question` when you are not sure a configuration works.
6. Build the contenders. The first one is the baseline. To isolate one numeric setting, give one baseline contender and a `sweep` (`parameter`, `values`): you get one contender per value.
7. When the user names a rule that correctness does not measure ("answers in Spanish", "names the policy number"), offer a custom evaluator: pick one from `get_status(catalog=["evaluators"])`, or write one with `save_evaluator`, and pass up to 8 ids in `evaluator_ids`. Its score is evidence; the verdict stays on correctness.
8. Tell the user the size of the run before you start it: contenders times cases answers, one judge call per answer, and one decision call per evaluator per answer. It spends money. Then call `create_experiment`.
9. Give the user `ui_url` at once. If the call returned a job that is not finished, read it with `get_experiment(experiment_id=...)` until it is. If the user wants to stop it, call `cancel_experiment`.
10. Read the result with the `read-experiment-result` skill. End with the experiment URL and a short answer: who wins on quality, latency and cost, and by how much over the baseline.

Never ask the user for a secret in the chat.
