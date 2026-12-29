import { expect, test } from "vitest";
import { MEASURED_METRICS } from "./measured-metrics";
import { METRIC_CATALOG } from "./metric-catalog";
import { SAMPLE_RETRIEVAL, SAMPLE_ROUGE } from "./metric-explainer-sample";
import { MEAN_COLUMNS } from "./scoreboard-columns";

const metricOf = (id: string) =>
	MEASURED_METRICS.find((metric) => metric.id === id);

test("every metric of the catalogue has its facts, under the same name", () => {
	expect(MEASURED_METRICS.map(({ id, label }) => [id, label])).toEqual(
		METRIC_CATALOG.map(({ metric, label }) => [metric, label]),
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
	const worse = MEASURED_METRICS.filter(({ better, examples }) => {
		const gap =
			(examples.good.score?.value ?? 0) - (examples.weak.score?.value ?? 0);
		return better === "higher" ? gap < 0 : gap > 0;
	});
	expect(worse.map((metric) => metric.id)).toEqual([]);
});

test("the good answer has the scores of the metric explainer", () => {
	const scoreOf = (id: string) => metricOf(id)?.examples.good.score?.value;
	expect(scoreOf("source_recall")).toBe(SAMPLE_RETRIEVAL.recall);
	expect(scoreOf("mean_reciprocal_rank")).toBe(SAMPLE_RETRIEVAL.reciprocalRank);
	expect(scoreOf("rouge_l_f1")).toBe(SAMPLE_ROUGE.f1);
});
