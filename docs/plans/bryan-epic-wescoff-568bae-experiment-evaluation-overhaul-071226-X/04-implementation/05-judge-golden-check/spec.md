# Judge golden check

| | |
|---|---|
| **What changes** | A labelled golden set and the `make check-judge` command measure how often the JEV judge agrees with human labels. |
| **Who notices** | The developer who edits a judge question or changes the judge model. |
| **Files** | 2 new · 1 edited · 0 deleted |
| **Depends on** | [Judge criteria](../01-judge-criteria/spec.md) (`DecisionAnswerJudge`, `PROMPT_VERSION`) |

## Today → Proposed

**Today.** Only fake-based tests touch the judge. They check the wiring. Nothing shows if the judge questions give the right verdict on known answers.

**Proposed.** `judge_golden_set.json` holds about 32 cases. A person gives each case one label and the expected verdict for every criterion. `make check-judge` runs the configured JEV judge on every case. It prints the agreement per criterion and per label, lists each disagreement, and fails below a minimum accuracy.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/judge_golden_set.json` | `NEW` | `~+420` | The labelled cases, in English and Spanish. |
| `apps/server/src/rag_server/judge_check.py` | `NEW` | `+128` | Loads the set, resolves the judge, runs it and prints the report. |
| `Makefile` | `EDIT` | `+4 −1` | The `check-judge` target. |

## What the user sees

```text
$ make check-judge
judge: ~typesafe/jev-latest · prompt a1b2c3d4e5f6 · 32 cases

criterion                 accuracy  false pass  false fail  mean p (true)  mean p (false)
correctness_probability     0.94        1           1          0.88           0.09
answer_completeness         0.88        2           2          0.81           0.22
context_faithfulness        0.91        2           1          0.86           0.14
question_relevance          1.00        0           0          0.93           0.05

label           cases  accuracy
right             6     1.00
partial           5     0.80
contradiction     4     1.00
unfaithful        5     0.80
...

disagreements:
  partial-es-02  answer_completeness  expected false  p=0.71
  unfaithful-03  context_faithfulness expected false  p=0.62

FAIL: answer_completeness accuracy 0.88 is below 0.90
```

## Steps

### Unit 8 — `feat(evaluation): add a judge golden set and the check-judge command`

- [x] **1. Write the golden set.** Write at least four cases for each label:
    - `right`
    - `extra_detail`
    - `partial`
    - `contradiction`
    - `wrong`
    - `unfaithful` (the answer is right but the context does not support it)
    - `refusal_correct`
    - `refusal_wrong`
    - `off_topic`

    Write half of the cases in Spanish. For each case, give the expected boolean of every criterion.
    - *Done when* the file parses with the `GoldenCase` model and every label has four cases or more.
- [x] **2. Write `judge_check.py`.** Mirror `okf_check.py`: a `main() -> int` with named exit codes. Resolve the judge through `composition` (the decision role default), then call `judge()` on every case.
    - *Done when* `python -m rag_server.judge_check --help` prints the options.
- [x] **3. Report the agreement.** A probability of 0.5 or more counts as `true`. For every criterion, print the accuracy, the false passes, the false fails and the mean probability per side. Then print the accuracy per label and every disagreement.
    - *Done when* a scripted decision model that inverts one answer shows that case as one disagreement.
- [x] **4. Fail below the minimum.** `--minimum-accuracy` defaults to 0.9. Return exit code 1 when a criterion is below it. Return 2 when no decision model is configured.
    - *Done when* a run with no decision connection prints how to configure one and exits with 2.
- [x] **5. Add the Make target.** Add `check-judge`. It runs `uv run python -m rag_server.judge_check $(ARGS)` with the `PYTHONPATH` of the Makefile.
    - *Done when* `make check-judge ARGS=--minimum-accuracy=0.8` runs the check.

> [!WARNING]
> Do not add `check-judge` to `make check`. It calls the paid JEV model and needs a network connection, so it stays a manual gate.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/judge_golden_set.json` (new)

```json
{
  "cases": [
    {
      "case_id": "partial-es-02",
      "label": "partial",
      "question": "¿Qué dos requisitos tiene la política de vacaciones?",
      "expected_answer": "Avisar con 15 días de antelación y tener la aprobación del responsable.",
      "context_texts": [
        "Las vacaciones se solicitan con 15 días de antelación y requieren la aprobación del responsable directo."
      ],
      "answer": "Hay que avisar con 15 días de antelación.",
      "expected": {
        "correctness_probability": true,
        "answer_completeness": false,
        "context_faithfulness": true,
        "question_relevance": true
      }
    }
  ]
}
```

### `apps/server/src/rag_server/judge_check.py` (new)

```python
"""Measure how often the answer judge agrees with the labelled golden set.

    make check-judge ARGS="--minimum-accuracy 0.9"
"""

GOLDEN_SET = files("rag_server").joinpath("judge_golden_set.json")
VERDICT_THRESHOLD = 0.5
DEFAULT_MINIMUM_ACCURACY = 0.9
EXIT_CODE_AGREES = 0
EXIT_CODE_BELOW_MINIMUM = 1
EXIT_CODE_NO_JUDGE = 2


class GoldenCase(BaseModel):
    case_id: str
    label: GoldenLabel
    question: str
    expected_answer: str
    context_texts: tuple[str, ...]
    answer: str
    expected: dict[JudgeCriterion, bool]


class CriterionAgreement(BaseModel):
    criterion: JudgeCriterion
    accuracy: float
    false_passes: int
    false_fails: int
    mean_probability_when_true: float | None
    mean_probability_when_false: float | None


def agreement(cases: Sequence[GoldenCase], judgments: Sequence[AnswerJudgment]) -> list[CriterionAgreement]: ...


def main(arguments: Sequence[str] | None = None) -> int:
    options = parsed_options(arguments)
    judge = configured_answer_judge()
    if judge is None:
        print("no decision model is configured: set DECISION_CONNECTION_ID or a decision default on Models")
        return EXIT_CODE_NO_JUDGE
    cases = GoldenSet.model_validate_json(GOLDEN_SET.read_text()).cases
    judgments = [judge.judge(AnswerJudgmentRequest(
        question=case.question,
        answer=case.answer,
        context_texts=case.context_texts,
        expected_answer=case.expected_answer,
    )) for case in cases]
    rows = agreement(cases, judgments)
    print_report(judge, cases, judgments, rows)
    below = [row for row in rows if row.accuracy < options.minimum_accuracy]
    return EXIT_CODE_BELOW_MINIMUM if below else EXIT_CODE_AGREES


if __name__ == "__main__":
    sys.exit(main())
```

> [!DECISION]
> `judge_check.py` sits next to `okf_check.py` and `admin_cli.py`, at the top of `rag_server`. It is an entry point, like `main`, so it may import `composition`.

> [!WARNING]
> Keep `agreement` a pure function. A test can then check the counts without a model call.

## Contracts

```python
GoldenLabel = Literal[
    "right", "extra_detail", "partial", "contradiction", "wrong",
    "unfaithful", "refusal_correct", "refusal_wrong", "off_topic",
]
```
