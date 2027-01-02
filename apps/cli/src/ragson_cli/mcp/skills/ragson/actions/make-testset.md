# Make a testset

A testset is a list of questions with their expected answers, written for one knowledge base. Every contender of an experiment answers the same cases.

1. Call `get_knowledge_base(knowledge_base_id=...)` and check that the knowledge base is published and has a ready index.
2. Call `get_testset(knowledge_base_id=...)`. If one fits, use it and stop.
3. Ask the open decisions with your question tool: how the cases are made (written by the user, imported from a file, or generated), how many cases or the generation depth, the kinds of question, and the testset name. A knowledge base the user already chose in the console is a fact: confirm it.
4. Call `create_testset` with a name, the knowledge base id and a `source`:
   - `{"kind": "cases", "cases": [{"question": ..., "expected_answer": ..., "category": ..., "expected_source_paths": [...], "source_page": ...}]}` when the user gives the questions. A category groups cases in the result; an expected source path is a file path from `get_knowledge_base`; `source_page` is optional, the page of the first path that holds the answer.
   - `{"kind": "file", "inbox_path": "..."}` imports a CSV or JSON file from the inbox folder.
   - `{"kind": "generate", "depth": "quick" | "balanced" | "extensive"}` asks a language model to write the cases. It spends money: tell the user first. If it returned a job that is not finished, read it with `get_testset(generation_id=...)` (the `job_id`) until `status` is `completed`; its `testset_id` is the new testset. When the files hold images and the model can read them, about 5% of the questions come from images; those cases have the category `image`. An index without OCR can not answer them.
5. Read the cases with `get_testset(testset_id=...)`. Fix a wrong case, add one or delete one with `edit_testset` (`upsert_cases`, `delete_case_ids`). Confirm a deletion with the user first.
6. Give the user the testset URL. It is ready for `create_experiment`.
