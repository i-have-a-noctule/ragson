import { expect, test } from "vitest";

import {
	activeExperiments,
	firstRunError,
	latestFailed,
} from "./experiment-overview";
import type { StrategyRun } from "./experiment-types";

const run = (error: string | null): StrategyRun => ({
	contender_id: "contender-1",
	strategy: "simple",
	index_id: "default",
	status: error ? "failed" : "done",
	error,
});

test("picks the newest experiment with each status", () => {
	const experiments = [
		{ experiment_id: "a", status: "running" as const },
		{ experiment_id: "b", status: "failed" as const },
		{ experiment_id: "c", status: "completed" as const },
		{ experiment_id: "d", status: "completed" as const },
		{ experiment_id: "e", status: "pending" as const },
	];
	expect(latestFailed(experiments)?.experiment_id).toBe("b");
	expect(
		latestFailed([
			{ experiment_id: "new", status: "completed" as const },
			{ experiment_id: "old", status: "failed" as const },
		]),
	).toBeUndefined();
	expect(
		activeExperiments(experiments).map(({ experiment_id }) => experiment_id),
	).toEqual(["a", "e"]);
	expect(latestFailed([])).toBeUndefined();
});

test("finds the first run error of an experiment", () => {
	const caseResult = (runs: StrategyRun[]) => ({
		case: {
			case_id: "1",
			question: "q",
			expected_answer: "",
			expected_source_paths: [],
		},
		runs,
	});
	expect(
		firstRunError({
			cases: [
				caseResult([run(null)]),
				caseResult([run("Groq 401"), run("later")]),
			],
		}),
	).toBe("Groq 401");
	expect(firstRunError({ cases: [caseResult([run(null)])] })).toBeNull();
});
