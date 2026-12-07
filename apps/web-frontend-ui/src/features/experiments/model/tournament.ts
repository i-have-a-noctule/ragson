import { type StrategyDirectory, strategyLabelOf } from "@/features/strategies";
import type {
	Contender,
	EvaluationCaseResult,
	StrategyRun,
	StrategyScorecard,
} from "./experiment-types";

/** What decides a case when both answers are right or both are wrong. */
export type TieBreak = "latency" | "cost";

export const TIE_BREAKS: readonly { id: TieBreak; label: string }[] = [
	{ id: "latency", label: "Faster wins ties" },
	{ id: "cost", label: "Cheaper wins ties" },
];

const CORRECTNESS_THRESHOLD = 0.5;
const EVEN_LATENCY_MS = 1;
const EVEN_COST_USD = 1e-7;
const FINISHED_RUN_STATUSES: ReadonlySet<StrategyRun["status"]> = new Set([
	"done",
	"failed",
]);

/** Right means the judge found it correct; without a correctness judge, every check passed. */
export function isRightAnswer(run: StrategyRun): boolean {
	const evaluation = run.evaluation;
	if (run.status !== "done" || !evaluation) return false;
	const correctness =
		evaluation.reference_metrics?.correctness_probability ?? null;
	return correctness === null
		? evaluation.passed
		: correctness >= CORRECTNESS_THRESHOLD;
}

const tieValueOf = (run: StrategyRun, tieBreak: TieBreak) =>
	(tieBreak === "latency"
		? run.result?.latency_ms
		: run.result?.token_usage.cost_usd) ?? Number.POSITIVE_INFINITY;

export type CaseReason = "answer" | TieBreak | "even";

export interface CaseOutcome {
	caseId: string;
	question: string;
	first: StrategyRun;
	second: StrategyRun;
	winner: "first" | "second" | "even";
	reason: CaseReason;
}

function decideCase(
	first: StrategyRun,
	second: StrategyRun,
	tieBreak: TieBreak,
): Pick<CaseOutcome, "winner" | "reason"> {
	const isFirstRight = isRightAnswer(first);
	if (isFirstRight !== isRightAnswer(second))
		return { winner: isFirstRight ? "first" : "second", reason: "answer" };
	const firstValue = tieValueOf(first, tieBreak);
	const secondValue = tieValueOf(second, tieBreak);
	const evenGap = tieBreak === "latency" ? EVEN_LATENCY_MS : EVEN_COST_USD;
	const isEven =
		firstValue === secondValue || Math.abs(firstValue - secondValue) < evenGap;
	if (isEven) return { winner: "even", reason: "even" };
	return {
		winner: firstValue < secondValue ? "first" : "second",
		reason: tieBreak,
	};
}

export interface Duel {
	firstWins: CaseOutcome[];
	secondWins: CaseOutcome[];
	even: CaseOutcome[];
	/** Cases both contenders finished. */
	shared: number;
	/** The share of shared cases the first contender takes, an even case counting half. */
	winRate: number | null;
}

const runOf = (caseResult: EvaluationCaseResult, contenderId: string) =>
	caseResult.runs.find((run) => run.contender_id === contenderId);

/** The first contender against the second, case by case, on the cases both have finished. */
export function duel(
	cases: readonly EvaluationCaseResult[],
	firstId: string,
	secondId: string,
	tieBreak: TieBreak,
): Duel {
	const outcomes: CaseOutcome[] = [];
	for (const caseResult of cases) {
		const first = runOf(caseResult, firstId);
		const second = runOf(caseResult, secondId);
		const isShared =
			first &&
			second &&
			FINISHED_RUN_STATUSES.has(first.status) &&
			FINISHED_RUN_STATUSES.has(second.status);
		if (!isShared) continue;
		outcomes.push({
			caseId: caseResult.case.case_id,
			question: caseResult.case.question,
			first,
			second,
			...decideCase(first, second, tieBreak),
		});
	}
	const firstWins = outcomes.filter((outcome) => outcome.winner === "first");
	const secondWins = outcomes.filter((outcome) => outcome.winner === "second");
	const even = outcomes.filter((outcome) => outcome.winner === "even");
	return {
		firstWins,
		secondWins,
		even,
		shared: outcomes.length,
		winRate: outcomes.length
			? (firstWins.length + even.length / 2) / outcomes.length
			: null,
	};
}

export interface Standing {
	contender: Contender;
	/** The row number of the contender, from 1, as on the New experiment screen. */
	number: number;
	beaten: number;
	lost: number;
	played: number;
	averageWinRate: number | null;
}

/** The ranking: most opponents beaten first, then the higher average win rate. */
export function standings(
	contenders: readonly Contender[],
	cases: readonly EvaluationCaseResult[],
	tieBreak: TieBreak,
): Standing[] {
	const rows = contenders.map((contender, position) => {
		const rates = contenders
			.filter((other) => other.contender_id !== contender.contender_id)
			.map(
				(other) =>
					duel(cases, contender.contender_id, other.contender_id, tieBreak)
						.winRate,
			)
			.filter((rate): rate is number => rate !== null);
		return {
			contender,
			number: position + 1,
			beaten: rates.filter((rate) => rate > 0.5).length,
			lost: rates.filter((rate) => rate < 0.5).length,
			played: rates.length,
			averageWinRate: rates.length
				? rates.reduce((total, rate) => total + rate, 0) / rates.length
				: null,
		};
	});
	return rows.sort(
		(first, second) =>
			second.beaten - first.beaten ||
			(second.averageWinRate ?? -1) - (first.averageWinRate ?? -1),
	);
}

export interface Rivalry {
	first: Contender;
	second: Contender;
	duel: Duel;
}

export function rivalries(
	contenders: readonly Contender[],
	cases: readonly EvaluationCaseResult[],
	tieBreak: TieBreak,
): Rivalry[] {
	return contenders.flatMap((first, position) =>
		contenders.slice(position + 1).flatMap((second) => {
			const result = duel(
				cases,
				first.contender_id,
				second.contender_id,
				tieBreak,
			);
			return result.shared ? [{ first, second, duel: result }] : [];
		}),
	);
}

/** The pairing whose win rate is nearest an even split. */
export const closestRivalry = (pairs: readonly Rivalry[]) =>
	[...pairs].sort(
		(first, second) =>
			Math.abs((first.duel.winRate ?? 0) - 0.5) -
			Math.abs((second.duel.winRate ?? 0) - 0.5),
	)[0] ?? null;

/** The share of decided cases that a right answer decided; the tie-break decided the rest. */
export function shareDecidedByAnswer(pairs: readonly Rivalry[]): number | null {
	const decided = pairs.flatMap(({ duel: result }) => [
		...result.firstWins,
		...result.secondWins,
	]);
	if (decided.length === 0) return null;
	return (
		decided.filter((outcome) => outcome.reason === "answer").length /
		decided.length
	);
}

/** The label of the contender a scorecard belongs to. */
export function contenderLabelOf(
	experiment: { contenders: readonly Contender[] },
	scorecard: StrategyScorecard,
	directory: StrategyDirectory,
): string {
	const contender = experiment.contenders.find(
		(candidate) => candidate.contender_id === scorecard.contender_id,
	);
	return contender
		? contenderLabel(contender, directory)
		: `${strategyLabelOf(directory, scorecard.strategy)} · ${scorecard.index_id}`;
}

/** The name a contender was saved with; an older experiment gets its architecture and index. */
export function contenderLabel(
	contender: Contender,
	directory: StrategyDirectory,
): string {
	if (contender.name) return contender.name;
	return `${strategyLabelOf(directory, contender.strategy)} · ${contender.index_id}`;
}
