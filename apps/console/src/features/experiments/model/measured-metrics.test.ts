import { expect, test } from "vitest";
import { MEASURED_METRICS } from "./measured-metrics";
import { METRIC_CATALOG } from "./metric-catalog";
import { SAMPLE_RETRIEVAL, SAMPLE_ROUGE } from "./metric-explainer-sample";
import { MEAN_COLUMNS } from "./scoreboard-columns";

const metricOf = (id: string) =>
	MEASURED_METRICS.find((metric) => metric.id === id);

test("every metric of the catalogue has its facts, under the same name", () => {
	const byName = (left: string[], right: string[]) =>
		left[0].localeCompare(right[0]);
	expect(
		MEASURED_METRICS.map(({ id, label }) => [id, label]).sort(byName),
	).toEqual(
		METRIC_CATALOG.map(({ metric, label }) => [metric, label]).sort(byName),
	);
});

test("a metric points the same way as its Scoreboard column", () => {
	expect(
		MEAN_COLUMNS.filter(
			(column) => metricOf(column.metric)?.better !== column.direction,
		),
	).toEqual([]);
});

test("the good answer never scores worse than the weak one", () => {
	const worse = MEASURED_METRICS.filter(({ better, measurement }) => {
		if (!measurement) return false;
		const { good, weak } = measurement.examples;
		const gap = good.score.value - weak.score.value;
		return better === "higher" ? gap < 0 : gap > 0;
	});
	expect(worse.map((metric) => metric.id)).toEqual([]);
});

test("the good answer has the scores of the metric explainer", () => {
	const scoreOf = (id: string) =>
		metricOf(id)?.measurement?.examples.good.score.value;
	expect(scoreOf("source_recall")).toBe(SAMPLE_RETRIEVAL.recall);
	expect(scoreOf("mean_reciprocal_rank")).toBe(SAMPLE_RETRIEVAL.reciprocalRank);
	expect(scoreOf("rouge_l_f1")).toBe(SAMPLE_ROUGE.f1);
});

test("only the four judge metrics have a prompt in place of a measurement", () => {
	expect(
		MEASURED_METRICS.filter((metric) => metric.measurement === null).map(
			(metric) => [metric.id, metric.scorer],
		),
	).toEqual([
		["correctness_probability", "judge"],
		["answer_completeness", "judge"],
		["question_relevance", "judge"],
		["context_faithfulness", "judge"],
	]);
});

test("a metric runs by itself unless a switch or the architecture decides", () => {
	const runsOf = (id: string) => metricOf(id)?.runs;
	expect(runsOf("source_recall")).toBe("always");
	expect(runsOf("correctness_probability")).toBe("by_default");
	expect(runsOf("hallucinated_character_fraction")).toBe("by_default");
	expect(runsOf("tool_call_count")).toBe("agentic");
});
