# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Superficial
- **Participation Level**: Solo crítico
- **Detail Level**: Pseudocode

## 💬 Q&A and Rationale

### 🧭 Placement
**Q:** Where does the metric explainer live?
**A:** A drawer on the experiment result screen, plus a Metrics list on the Architectures screen.
**Decision:** A wide `SideDrawer` (level 3) opens from the result views through `?explain=`. A Metrics tab on `/strategies` (level 1) lets the user browse every metric without an experiment.
**Rejected:** Drawer only leaves no place to learn before the first experiment. A Learn screen only forces the user to leave the result.

### 🎞️ Animation scope
**Q:** How many metrics get an animated SVG scene?
**A:** The core metrics are animated. The rest get copy.
**Decision:** Animate the four judge criteria (one scene, one variant per criterion), the five retrieval metrics (one ranked-list scene, one variant per metric), ROUGE-L (precision, recall and F1) and the winner pick. Every other metric gets a summary, a formula line, a worked example, "Good for" and "Watch out for".
**Rejected:** 25 animated scenes cost too much for metrics that users seldom read. No animation loses the main teaching value.

### 📚 Copy source
**Q:** Where does the metric copy live?
**A:** Frontend model.
**Decision:** `METRIC_EXPLAINERS` lives in `features/experiments/model/metric-explainers.ts`, next to `scoreboard-columns.ts`. No backend change.
**Rejected:** A catalog endpoint adds a server change for copy that only the frontend reads.

### 🏆 Verdict
**Q:** Does the explainer also teach how the verdict picks a winner?
**A:** Yes.
**Decision:** Add a "How we pick a winner" entry. It explains the quality margin, the tie-break, the win rate and the even band. It opens from the Head to head heading and from the verdict.
**Rejected:** Metrics only leaves the most important number of the screen unexplained.

## 🤖 Assumptions taken by the agent

- The engine moves to `shared/ui/explainer/` and `shared/lib/explainer-*.ts`. Rule 1 requires the move on the second use by another feature.
- `ExplainerPlayer` gets two optional props: `meta` and `legend`. The defaults keep the architecture text and legend.
- The drawer search param is `explain`, because `metric` already holds the Categories metric.
- The sample is one question on the Noctule Corp sample, with five retrieved sources and three expected sources. The same sample feeds every retrieval variant, so the user can compare the five numbers.
- The product has no F1 over sources. The ROUGE-L entry teaches precision, recall and F1. The Precision@k and Source recall entries say why both matter.
- The Compare answers drawer does not link to the explainer. The user reaches it from the Scoreboard of the same screen.
