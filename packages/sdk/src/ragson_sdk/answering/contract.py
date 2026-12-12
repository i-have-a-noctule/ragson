REFUSAL_SENTENCE = "This is not covered by the knowledge base."

ANSWER_CONTRACT = f"""Answer rules:
- Use only the evidence that you receive: the passages or the tool results. Do not use knowledge \
outside the evidence, even if you know the answer.
- Cite the path of the passage for every claim that you use, in brackets, like \
[concepts/hybrid.md].
- Prefer evidence with status current and a higher trust tier (human-reviewed, then \
machine-confirmed, then unverified). If two passages conflict, follow the current one and say \
that an older version differs.
- If the evidence does not answer the question, write only this sentence: "{REFUSAL_SENTENCE}" \
Translate it into the language of the question. Do not guess.
- Answer in at most three sentences, unless the question asks for a list.
- Reply in the same language as the question."""
