# Write an evaluator

A custom evaluator scores every answer of an experiment against one rule that correctness does not measure ("answers in Spanish", "names the policy number"). The decision model reads its instruction and returns the probability that the pass criterion holds. Its score is evidence: the verdict of an experiment stays on correctness.

1. Read the evaluators that exist with `get_status(catalog=["evaluators"])`. If one already checks the rule, use its id and stop.
2. Ask the open decisions with your question tool: what the evaluator checks, when an answer passes, when it fails, and the evaluator name.
3. Write the instruction. It can hold the placeholders `{{question}}`, `{{answer}}` (without citations), `{{cited_answer}}`, `{{passages}}`, `{{expected_answer}}`, `{{category}}` and `{{expected_sources}}`. Show it to the user with the two criteria.
4. Call `save_evaluator(evaluator={"name": ..., "description": ..., "instruction": ..., "pass_criterion": ..., "fail_criterion": ...})`. Pass `evaluator_id` only to update a saved evaluator (`evl_...`); a built-in evaluator can not change.
5. Give the user `ui_url`. Pass the id in `evaluator_ids` of `create_experiment`, or of `rescore_experiment` for a finished experiment. Each evaluator adds one decision call per answer: tell the user before an experiment runs.
