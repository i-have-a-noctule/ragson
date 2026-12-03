import { expect, test } from "vitest";

import {
	caseVerdictOf,
	orderByCategory,
	startsCategory,
} from "./case-verdicts";
import {
	comparesArchitectures,
	formatDelta,
	trendOf,
} from "./experiment-comparison";
import { readExperimentRequest } from "./experiment-requests";
import { comparableExperiments, experimentProgress } from "./experiment-status";
import type {
	CaseVerdictRow,
	ExperimentDraft,
	StrategyRun,
} from "./experiment-types";

const run = (status: StrategyRun["status"], passed?: boolean): StrategyRun => ({
	strategy: "simple",
	index_id: "default",
	status,
	evaluation:
		passed === undefined
			? null
			: {
					passed,
					gates: [],
					flagged_spans: [],
					unsupported_figures: [],
					evaluation_errors: [],
					reference_metrics: { correctness_probability: 0.8 },
				},
});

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
	expect(
		ordered.map((_, position) => startsCategory(ordered, position)),
	).toEqual([true, true, false, true]);
});

test("describes a scored run with its correctness", () => {
	expect(caseVerdictOf(run("done", true))).toEqual({
		kind: "scored",
		passed: true,
		label: "Passed · correct (80%)",
	});
	expect(caseVerdictOf(run("done"))).toEqual({ kind: "unscored" });
});

test("counts finished runs and finds comparable experiments", () => {
	const experiment = { experiment_id: "a", knowledge_base_id: "docs" };
	const cases = [{ ...row("1", null), runs: [run("done"), run("running")] }];
	expect(experimentProgress({ cases })).toEqual({
		finishedRuns: 1,
		totalRuns: 2,
		failedRuns: 0,
	});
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

test("validates a draft before building the request", () => {
	const draft: ExperimentDraft = {
		name: " Hybrid vs simple ",
		knowledgeBaseId: "docs",
		datasetId: "support",
		strategies: new Set(["hybrid_bm25", "simple", "agentic"]),
		unavailableStrategies: new Map([["agentic", "No graph"]]),
		baselineStrategy: "agentic",
		indexIds: ["default"],
		providers: {},
	};
	const noOverrides = () => ({});
	expect(readExperimentRequest({ ...draft, name: " " }, noOverrides)).toEqual({
		ok: false,
		message: "Name the experiment first.",
	});
	expect(readExperimentRequest(draft, noOverrides)).toEqual({
		ok: true,
		request: {
			name: "Hybrid vs simple",
			dataset_id: "support",
			knowledge_base_id: "docs",
			strategies: ["simple", "hybrid_bm25"],
			index_ids: ["default"],
			providers: {},
			parameters: {},
			baseline_strategy: null,
		},
	});
});

test("a difference column needs two or more architectures", () => {
	expect(comparesArchitectures([])).toBe(false);
	expect(
		comparesArchitectures([{ strategy: "simple" }, { strategy: "simple" }]),
	).toBe(false);
	expect(
		comparesArchitectures([{ strategy: "simple" }, { strategy: "agentic" }]),
	).toBe(true);
});
