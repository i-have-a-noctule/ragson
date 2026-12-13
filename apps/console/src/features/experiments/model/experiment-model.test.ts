import { expect, test } from "vitest";

import { orderByCategory } from "./case-verdicts";
import { formatDelta, trendOf } from "./experiment-comparison";
import { comparableExperiments } from "./experiment-status";
import type { CaseVerdictRow } from "./experiment-types";

const row = (caseId: string, category: string | null): CaseVerdictRow => ({
	case: {
		case_id: caseId,
		question: caseId,
		expected_answer: "",
		expected_source_paths: [],
	},
	category,
	runs: [],
});

test("formats deltas and judges their direction", () => {
	expect(formatDelta("latency_ms", -1500)).toBe("−1.5 s");
	expect(formatDelta("correctness_probability", 0.12)).toBe("+12%");
	expect(formatDelta("source_recall", 0)).toBe("0%");
	expect(trendOf("latency_ms", -10)).toBe("better");
	expect(trendOf("correctness_probability", -0.1)).toBe("worse");
	expect(trendOf("gate_pass_rate", 0)).toBe("same");
});

test("formats a cost delta as a cost, so a small one does not read as zero", () => {
	expect(formatDelta("cost_usd", -0.0012)).toBe("−$0.0012");
	expect(formatDelta("cost_usd", 0.0003)).toBe("+$0.0003");
	expect(trendOf("cost_usd", -0.0001)).toBe("better");
});

test("groups verdict rows by category with uncategorized last", () => {
	const ordered = orderByCategory([
		row("1", null),
		row("2", "pricing"),
		row("3", "hr"),
		row("4", "pricing"),
	]);
	expect(ordered.map((item) => item.case.case_id)).toEqual([
		"3",
		"2",
		"4",
		"1",
	]);
});

test("finds comparable experiments", () => {
	const experiment = { experiment_id: "a", knowledge_base_id: "docs" };
	expect(
		comparableExperiments(
			[
				{ experiment_id: "a", status: "completed", knowledge_base_id: "docs" },
				{ experiment_id: "b", status: "completed", knowledge_base_id: "docs" },
				{ experiment_id: "c", status: "failed", knowledge_base_id: "docs" },
				{ experiment_id: "d", status: "completed", knowledge_base_id: "wiki" },
			],
			experiment,
		).map((candidate) => candidate.experiment_id),
	).toEqual(["b"]);
});
