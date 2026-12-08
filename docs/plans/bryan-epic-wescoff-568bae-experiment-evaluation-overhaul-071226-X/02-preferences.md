# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Evaluation method

**Q:** How should the LLM judge evaluate? Today JEV answers one yes/no question and never sees the context.
**A:** Multi-criteria JEV.
**Decision:** One JEV call per answer asks four decision questions: correctness, completeness, faithfulness to the retrieved context, and relevance to the question. Each answer becomes its own metric in [0, 1].
**Rejected:** Pairwise JEV. Its cost grows with the square of the contender count.

**Q:** Which deterministic metrics should the evaluation add?
**A:** ROUGE-L and Retrieval @k.
**Decision:** Add `rouge_l_f1`, `hit_rate_at_k` and `precision_at_k`. The value k is the number of passages sent to the model. Token F1, exact match and semantic similarity are not added.
**Rejected:** Answer overlap and semantic similarity. The user did not select them.

**Q:** How do we check that the judge prompt scores correctly?
**A:** A golden set and a command.
**Decision:** A versioned file of labelled judge cases. `make check-judge` runs the real JEV on it and prints the accuracy, false positives and false negatives per criterion and per label.
**Rejected:** A UI screen. A test that uses fakes checks the wiring only, not the quality of the judge.

**Q:** Should a finished experiment be re-scored without new pipeline runs?
**A:** Yes, with a re-score endpoint.
**Decision:** `POST /experiments/{id}/rescore` evaluates the stored answers again and rebuilds the scorecards. A button on the result screen starts it.
**Rejected:** No re-score. Old experiments would show empty columns.

### 🏷️ Scoring rules

**Q:** How should a failed run count in the scorecards?
**A:** Exclude it and show the coverage.
**Decision:** Failed runs stay out of the means. Every `MetricSummary` gets `total_count`, and the scoreboard shows "scored / total" next to each mean.
**Rejected:** Count a failed run as 0. The user prefers to keep a clean mean and see the coverage.

**Q:** What duel rule do you want?
**A:** Use the correctness score first.
**Decision:** The higher correctness score wins when the gap is 0.10 or more. Below 0.10 the latency or cost tie-break decides. This applies also when both answers are wrong.
**Rejected:** Tie-break only if both answers are right. Keep the current rule.

**Q:** What margin makes two judge scores equal?
**A:** 0.10.
**Decision:** `QUALITY_MARGIN = 0.1`, a constant in `tournament.ts`.
**Rejected:** 0.05 and 0.20. A setting on the screen.

**Q:** What happens when the judge fails on one run but works on the other?
**A:** Mark the case "not judged".
**Decision:** The case leaves that duel and shows as "not judged" with the error of the judge. The rule never changes inside one experiment. An experiment with no judge uses the gates for every case.
**Rejected:** Keep the fallback to the gates.

### 🏷️ Statistics and storage

**Q:** Where should the latency statistics be computed?
**A:** In the backend scorecard.
**Decision:** `MetricSummary` gets p50, p90 and p99. `StrategyScorecard.stage_latency` holds one summary per latency component. Re-score and comparison read the same numbers.
**Rejected:** The frontend only. The numbers would live only in the browser.

**Q:** How should the experiment record the judge?
**A:** Store the identity of the judge.
**Decision:** `Experiment.judge` stores the resolved model, the prompt version (a hash of the four questions), the judged answer count and the judge cost. The comparison view warns when two experiments used a different judge.
**Rejected:** No change.

**Q:** Should cost become a scorecard metric?
**A:** Pipeline cost only.
**Decision:** Add `cost_usd` to `CostMetric`, with the mean per answer. The judge cost goes in `Experiment.judge` only, and the scoreboard does not show it.
**Rejected:** Pipeline cost plus judge cost in the scoreboard. No cost metric.

### 🏷️ Result screen

**Q:** How should the result screen be organized?
**A:** Underline tabs.
**Decision:** The tabs are Overview, Scoreboard, Latency, Categories and Questions. The tab lives in `?view=`.
**Rejected:** One long page.

**Q:** How do you inspect one question across contenders?
**A:** A list and an inspector.
**Decision:** The left side is the question list with one verdict dot per contender. The right side is the selected question: the expected answer, and a contender selector that shows its answer, the judge criteria, every metric with its reason, the passages and the stage latency.
**Rejected:** All answers side by side. A compare of two contenders.

**Q:** Which comparisons per category do you need?
**A:** Correctness per category, any metric per category, and win rate per category.
**Decision:** The Categories tab shows a metric matrix with a metric selector (correctness is the default) and a win-rate matrix per category.
**Rejected:** Latency per category as its own view. The metric selector can still show `latency_ms`.

### 🏷️ Decisions the agent took

- **Judge contract rename.** `CorrectnessJudge` becomes `AnswerJudge`, because it now judges four criteria. The wire field `correctness_judge_configured` keeps its name.
- **Judge answer.** The judge reads `answer_prose` (no citation paths) and the retrieved passages. Each passage is cut to 2000 characters.
- **Judge without a reference.** On `/rag/execute` there is no case, so the judge asks only faithfulness and relevance.
- **Stage latency keys.** The keys are the backend `LatencyComponent` names plus `unattributed`. The frontend keeps the grouping into stages and sums the means. The percentiles show per component.
- **Re-score writes once.** It writes the new evaluations at the end. If it fails, the stored experiment stays as it was.
