---
name: read-experiment-result
description: Read the result of a finished Ragson experiment and explain it. Use when the user asks who won a comparison, why a contender lost a question, or how two runs or two contenders differ.
---

# Read an experiment result

One experiment gives one verdict: who answers best on quality. Latency, cost and the other metrics are evidence for that verdict, never a second winner.

1. Call `get_experiment(experiment_id=...)`, or `get_experiment(knowledge_base_id=...)` to find the experiment first. If `status` is `pending` or `running`, call it again until it ends. A `cancelled` experiment has only some of its answers, so do not name a winner from it.
2. Read the report: the verdict (the best contender and its gap over the baseline), the standings, the head to head win rates and the price of quality (each step up in quality and what it costs). A pairing between 45% and 55% is even.
3. Find the questions where the contenders disagree: `get_experiment(experiment_id=..., case_filter="disagree")`. Use `baseline_not_right` or `nobody_right` for the hard cases, and `order="hardest"`.
4. Read one question with `get_experiment(experiment_id=..., case_id=...)`: every answer, its judge scores and its passages.
5. Find where an answer went wrong with `get_experiment(experiment_id=..., case_id=..., contender=...)`: the audit shows each stage, what it ranked and what it dropped.
6. Compare two contenders case by case with `get_experiment(experiment_id=..., duel=[first_contender_id, second_contender_id])`, or compare with an earlier experiment with `get_experiment(experiment_id=..., with_experiment_id=...)`.
7. If the judge changed, `rescore_experiment` scores the stored answers again; `evaluator_ids` changes the custom evaluators (an empty list removes them). It spends money: ask the user first.

Name contenders by name, never by number. End with the experiment URL and the answer to the user's question.
