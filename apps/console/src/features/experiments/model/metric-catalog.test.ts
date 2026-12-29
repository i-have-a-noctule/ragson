import { expect, test } from "vitest";
import { METRIC_CATALOG } from "./metric-catalog";
import { METRICS_OUTSIDE_THE_SCOREBOARD_ORDER } from "./metric-displays";
import { isExplainedTopic } from "./metric-explainers";
import { MEAN_COLUMNS } from "./scoreboard-columns";

const metricsFrom = (source: string) =>
	METRIC_CATALOG.filter((row) => row.source === source).map((row) => row.label);

test("the catalogue holds every metric once, each with its explanation", () => {
	const metrics = METRIC_CATALOG.map((row) => row.metric);
	expect(new Set(metrics).size).toBe(metrics.length);
	expect(metrics).toHaveLength(
		MEAN_COLUMNS.length + METRICS_OUTSIDE_THE_SCOREBOARD_ORDER.length,
	);
	expect(metrics.filter((metric) => !isExplainedTopic(metric))).toEqual([]);
});

test("only the metrics behind a scoring switch cost calls", () => {
	expect(metricsFrom("Judge")).toEqual([
		"Correct",
		"Complete",
		"Faithful",
		"Relevant",
	]);
	expect(metricsFrom("Embeddings")).toEqual([
		"Question-context similarity",
		"Over-refusal",
	]);
	expect(metricsFrom("Local model")).toEqual(["Hallucinated"]);
	expect(
		METRIC_CATALOG.filter((row) => row.source === "Code").every(
			(row) => row.cost === "Free",
		),
	).toBe(true);
});
