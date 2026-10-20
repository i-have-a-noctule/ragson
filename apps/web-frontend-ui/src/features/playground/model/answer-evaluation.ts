import { formatInt } from "@/shared/lib/format";
import type {
	AnswerEvaluation,
	GateName,
	GateResult,
	GateStatus,
	ReferenceFreeMetric,
	StrategyRun,
} from "./playground-types";

const PERCENT = 100;
const PRECISE_PERCENT_DECIMAL_PLACES = 1;
const SIMILARITY_DECIMAL_PLACES = 2;
const AGENTIC_STRATEGY = "agentic";

export const GATE_LABELS: Record<GateName, string> = {
	unsupported_figures: "Invented figures",
	hallucination_detector: "Detector",
	retrieval_answer_mismatch: "Question match",
};

export const GATE_STATUS_LABELS: Record<GateStatus, string> = {
	passed: "Passed",
	failed: "Failed",
	not_evaluated: "Not checked",
};

export type FlaggedSpan = AnswerEvaluation["flagged_spans"][number];

export type EvaluationFinding =
	| { key: string; kind: "figures"; figures: string[] }
	| { key: string; kind: "spans"; spans: FlaggedSpan[] }
	| { key: string; kind: "text"; text: string };

export const formatPrecisePercent = (fraction: number) =>
	`${(fraction * PERCENT).toFixed(PRECISE_PERCENT_DECIMAL_PLACES)}%`;

export const formatSimilarity = (similarity: number) =>
	similarity.toFixed(SIMILARITY_DECIMAL_PLACES);

export const evaluationOf = (run: StrategyRun) => run.evaluation ?? null;

export const gateOf = (
	evaluation: AnswerEvaluation,
	gate: GateName,
): GateResult | undefined =>
	evaluation.gates.find((gateResult) => gateResult.name === gate);

export const gateStatusOf = (
	evaluation: AnswerEvaluation,
	gate: GateName,
): GateStatus => gateOf(evaluation, gate)?.status ?? "not_evaluated";

export const metricOf = (
	evaluation: AnswerEvaluation,
	metric: ReferenceFreeMetric,
) => evaluation.reference_free_metrics?.[metric] ?? null;

function agentFinding(evaluation: AnswerEvaluation): string {
	const toolCalls = metricOf(evaluation, "tool_call_count") ?? 0;
	const repeatedSearches = metricOf(evaluation, "duplicate_search_count") ?? 0;
	const evidencePath = metricOf(evaluation, "evidence_path_score");
	const evidenceText =
		evidencePath === null
			? "cited no documents"
			: `opened ${formatPrecisePercent(evidencePath)} of the documents it cited`;
	return `Agent made ${formatInt(toolCalls)} tool calls, repeated ${formatInt(repeatedSearches)} searches and ${evidenceText}.`;
}

function gateFailureFindings(
	evaluation: AnswerEvaluation,
): EvaluationFinding[] {
	return evaluation.gates
		.filter(
			(gate) => gate.status === "failed" && gate.name !== "unsupported_figures",
		)
		.map((gate) => ({
			key: `gate-${gate.name}`,
			kind: "text",
			text: `${GATE_LABELS[gate.name]} failed: ${gate.detail}`,
		}));
}

export function evaluationFindings(
	run: StrategyRun,
	evaluation: AnswerEvaluation,
): EvaluationFinding[] {
	const findings: EvaluationFinding[] = [];
	const uniqueFigures = [...new Set(evaluation.unsupported_figures)];
	if (uniqueFigures.length) {
		findings.push({
			key: "unsupported-figures",
			kind: "figures",
			figures: uniqueFigures,
		});
	}
	if (evaluation.flagged_spans.length) {
		findings.push({
			key: "flagged-spans",
			kind: "spans",
			spans: evaluation.flagged_spans,
		});
	}
	findings.push(...gateFailureFindings(evaluation));
	const outsideCitations =
		metricOf(evaluation, "citations_outside_context_count") ?? 0;
	if (outsideCitations) {
		findings.push({
			key: "outside-citations",
			kind: "text",
			text: `Cites ${formatInt(outsideCitations)} documents it never retrieved.`,
		});
	}
	if (metricOf(evaluation, "over_refusal")) {
		findings.push({
			key: "over-refusal",
			kind: "text",
			text: "Declined to answer although the passages closely match the question.",
		});
	}
	for (const error of new Set(evaluation.evaluation_errors)) {
		findings.push({
			key: `evaluation-error-${error}`,
			kind: "text",
			text: `Check could not run: ${error}`,
		});
	}
	if (run.strategy === AGENTIC_STRATEGY) {
		findings.push({
			key: "agent",
			kind: "text",
			text: agentFinding(evaluation),
		});
	}
	return findings;
}
