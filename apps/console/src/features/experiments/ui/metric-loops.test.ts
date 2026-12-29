import { describe, expect, it } from "vitest";
import { loopProblems } from "@/shared/ui/explainer/loop-contract";
import { EXPLAINED_TOPIC_ORDER } from "../model/metric-explainers";
import { SCOREBOARD_GROUPS } from "../model/scoreboard-columns";
import {
	columnLoopOf,
	LATENCY_LOOPS,
	metricTopicLoop,
	PARALLEL_RUNS_LOOP,
	SWEEP_LOOP,
} from "./metric-loops";
import { VERDICT_LOOPS } from "./VerdictLoopLabel";

const COLUMNS = SCOREBOARD_GROUPS.flatMap((group) => group.columns);

describe("metric loops", () => {
	it("draws a short readable loop for every metric and verdict concept", async () => {
		const loops = [
			...EXPLAINED_TOPIC_ORDER.map(metricTopicLoop),
			...COLUMNS.map(columnLoopOf),
			...Object.values(LATENCY_LOOPS),
			...Object.values(VERDICT_LOOPS),
			SWEEP_LOOP,
			PARALLEL_RUNS_LOOP,
		];
		const problems = await Promise.all(loops.map(loopProblems));
		expect(problems.flat()).toEqual([]);
	});

	it("names a column as the Scoreboard does and says which way is better", () => {
		const tail = COLUMNS.find((column) => column.statistic !== "mean");
		expect(tail && columnLoopOf(tail)).toMatchObject({
			name: tail?.label,
			better: "lower",
			question: LATENCY_LOOPS.p90.question,
		});
	});

	it("plays the loop of your own metric for a custom column", () => {
		const [column] = COLUMNS;
		expect(
			columnLoopOf({ ...column, metric: "custom:tone", label: "Tone" }),
		).toMatchObject({
			name: "Tone",
			question: "How does a question that you write become a score?",
		});
	});
});
