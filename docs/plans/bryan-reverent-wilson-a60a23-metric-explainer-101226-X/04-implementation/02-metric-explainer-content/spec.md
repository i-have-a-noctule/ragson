# Metric explainer content

| | |
|---|---|
| **What changes** | Every metric gets a summary, a formula, a worked example, "Good for" and "Watch out for". |
| **Who notices** | Nobody yet. The drawer and the library read it later. |
| **Files** | 3 new · 1 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** A metric has one `description` sentence in `SCOREBOARD_GROUPS`. Seven metrics outside the Scoreboard have a label only.

**Proposed.** `METRIC_EXPLAINERS` holds the full copy of every metric and of the winner pick. A sample module computes the numbers of every worked example.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `src/features/experiments/model/metric-explainers.ts` | `NEW` | `~+420` | `METRIC_EXPLAINERS`, `EXPLAINED_TOPIC_ORDER`, `explainedTopicOf`. |
| `src/features/experiments/model/metric-explainer-sample.ts` | `NEW` | `~+120` | The sample question, the ranked sources and the pure score functions. |
| `src/features/experiments/model/metric-explainers.test.ts` | `NEW` | `~+60` | Checks the labels, the coverage and the sample numbers (rule 12). |
| `src/features/experiments/index.ts` | `EDIT` | `~+3` | Export the topic type for the route. |

## Steps

### Unit 2 — `feat(experiments): add the copy of every evaluation metric`

- [ ] **5. Define the topic key.** A topic is a `MetricName`, a scorecard metric, or `"winner"`.
    - *Done when* `ExplainedTopic` type-checks against the generated wire types.
- [ ] **6. Write the sample.** Use one question, five retrieved sources and three expected sources.
    - *Done when* the sample scores equal the backend formulas for this input.
- [ ] **7. Write the copy of each metric.** Group the topics as `SCOREBOARD_GROUPS` does. Add the "Other signals" group and the "Verdict" group.
    - *Done when* every Scoreboard column and every `METRICS_OUTSIDE_THE_SCOREBOARD` entry has a topic.
- [ ] **8. Read each label from the existing displays.** Never type a label twice.
    - *Done when* the label of each topic equals its `METRIC_DISPLAYS` label.

> [!WARNING]
> Write the copy in plain words first, then the formula. The reader is not a data scientist.

## Changes

### `src/features/experiments/model/metric-explainers.ts` (new)

Pseudocode:

1. Declare `ExplainedTopic = MetricName | ScorecardMetric | "winner"`.
2. Declare `MetricExplainer` (see Contracts).
3. Build `METRIC_EXPLAINERS: Record<ExplainedTopic, MetricExplainer>`. For each topic:
    - `group`: the id of its `SCOREBOARD_GROUPS` group, or `"other"`, or `"verdict"`.
    - `summary`: one sentence: what question the metric answers.
    - `howItWorks`: two to four plain sentences.
    - `formula`: one mono line, for example `matched expected sources ÷ expected sources`.
    - `example`: one sentence with numbers from the sample, for example "2 of the 3 expected sources came back: 0.67".
    - `goodFor`, `watchOutFor`: two or three items each.
    - `needsTestset`: `true` for the reference metrics.
    - `scene`: the scene key of module 3, or `null`.
4. Export `EXPLAINED_TOPIC_ORDER`: the groups in Scoreboard order, then "other", then "verdict".
5. Export `explainedTopicOf(value: string | undefined): ExplainedTopic`. An unknown value falls back to `correctness_probability`.
6. Export `labelOfTopic(topic)`: read `METRIC_DISPLAYS`; `"winner"` reads "How we pick a winner".

Copy notes for the hard metrics:

| Topic | Key idea to teach |
|---|---|
| `precision_at_k` | Of what the search sent, how much was useful. Noise costs tokens and confuses the model. |
| `source_recall` | Of what was needed, how much was found. A missing source makes a right answer impossible. |
| `hit_rate_at_k` | Did at least one needed source arrive. A loose floor, not a quality score. |
| `mean_reciprocal_rank` | How high the first needed source sits. Rank 1 is 1, rank 2 is 0.5, rank 4 is 0.25. |
| `normalized_discounted_cumulative_gain` | Every needed source counts, a lower rank counts less (1/log2(rank+1)), divided by the best possible order. |
| `rouge_l_f1` | Precision and recall of the longest shared word sequence. F1 is their harmonic mean, so one low side pulls it down. |
| `correctness_probability` and the other judge criteria | A second model reads the answer and gives the probability of "yes" to one question. |
| `hallucinated_character_fraction` | A small detector model marks answer characters that the passages do not support. |
| `winner` | A gap of 10 points or more in Correct decides a case. A smaller gap goes to the tie-break. A win rate from 45% to 55% is even. |

> [!DECISION]
> Mirror `QUALITY_MARGIN` and `EVEN_WIN_RATE_BAND` from `win-rate-matrix.ts` in the winner copy. Never type the numbers again.

### `src/features/experiments/model/metric-explainer-sample.ts` (new)

Pseudocode:

1. `SAMPLE_RANKED_SOURCES`: five paths in rank order. Ranks 2 and 4 hold expected sources. The third expected source is missing. The expected values are: Hit@k 1, Precision@k 0.40, Source recall 0.67, MRR 0.50, nDCG ≈ 0.50.
2. `SAMPLE_EXPECTED_SOURCES`: three paths.
3. Pure functions that mirror `metrics/retrieval.py`: `hitRateAtK`, `precisionAtK`, `sourceRecall`, `reciprocalRank`, `normalizedDiscountedCumulativeGain`.
4. `SAMPLE_ANSWER` and `SAMPLE_EXPECTED_ANSWER` with a known longest common word sequence. `rougeL(answer, expected)` returns `{ lcs, precision, recall, f1 }`.

> [!NOTE]
> Rule 12 asks for a Vitest test next to this logic. Assert the five retrieval values and the ROUGE-L triple for the sample.

## Contracts

```ts
export type ExplainedTopic = MetricName | ScorecardMetric | "winner";
export type MetricSceneKey =
  | "judge" | "retrieval" | "rouge" | "winner";

export interface MetricExplainer {
  topic: ExplainedTopic;
  group: ScoreboardGroupId | "other" | "verdict";
  summary: string;
  howItWorks: readonly string[];
  formula: string;
  example: string;
  goodFor: readonly string[];
  watchOutFor: readonly string[];
  needsTestset: boolean;
  scene: MetricSceneKey | null;
}

export const METRIC_EXPLAINERS: Record<ExplainedTopic, MetricExplainer>;
export const EXPLAINED_TOPIC_ORDER: readonly ExplainedTopic[];
export function explainedTopicOf(value: string | undefined): ExplainedTopic;
export function labelOfTopic(topic: ExplainedTopic): string;
```
