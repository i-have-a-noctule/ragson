import { type StrategyDirectory, strategyLabelOf } from "@/features/strategies";
import type {
	Contender,
	EvaluationCaseResult,
	Experiment,
	StrategyRun,
	StrategyScorecard,
} from "./experiment-types";

/** What decides a case when the two answers are equal on quality. */
export type TieBreak = "latency" | "cost";

export const TIE_BREAKS: readonly { id: TieBreak; label: string }[] = [
	{ id: "latency", label: "Faster wins ties" },
	{ id: "cost", label: "Cheaper wins ties" },
];

const CORRECTNESS_THRESHOLD = 0.5;
/** Two quality scores closer than this are equal, so the tie-break decides. */
export const QUALITY_MARGIN = 0.1;
const EVEN_LATENCY_MS = 1;
const EVEN_COST_USD = 1e-7;
const FINISHED_RUN_STATUSES: ReadonlySet<StrategyRun["status"]> = new Set([
	"done",
	"failed",
]);

/** Where the quality of a run comes from: the judge score, or the checks when no judge ran. */
export type ScoringRule = "judge" | "gates";

export const scoringRuleOf = (
	experiment: Pick<Experiment, "correctness_judge_configured">,
): ScoringRule => (experiment.correctness_judge_configured ? "judge" : "gates");

/** The quality of a finished run in [0, 1]; null when the judge gave it no score. */
export function qualityOf(run: StrategyRun, rule: ScoringRule): number | null {
	if (run.status === "failed") return 0;
	const evaluation = run.evaluation;
	if (run.status !== "done" || !evaluation) return null;
	if (rule === "gates") return evaluation.passed ? 1 : 0;
	return evaluation.reference_metrics?.correctness_probability ?? null;
}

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

export type CaseReason = "answer" | TieBreak | "even" | "not_judged";

export interface CaseOutcome {
	caseId: string;
	question: string;
	first: StrategyRun;
	second: StrategyRun;
	firstQuality: number | null;
	secondQuality: number | null;
	winner: "first" | "second" | "even" | "not_judged";
	reason: CaseReason;
}

function decideCase(
	first: StrategyRun,
	second: StrategyRun,
	tieBreak: TieBreak,
	rule: ScoringRule,
): Omit<CaseOutcome, "caseId" | "question" | "first" | "second"> {
	const firstQuality = qualityOf(first, rule);
	const secondQuality = qualityOf(second, rule);
	const qualities = { firstQuality, secondQuality };
	if (firstQuality === null || secondQuality === null)
		return { ...qualities, winner: "not_judged", reason: "not_judged" };
	const isQualityGap = Math.abs(firstQuality - secondQuality) >= QUALITY_MARGIN;
	if (isQualityGap)
		return {
			...qualities,
			winner: firstQuality > secondQuality ? "first" : "second",
			reason: "answer",
		};
	const firstValue = tieValueOf(first, tieBreak);
	const secondValue = tieValueOf(second, tieBreak);
	const evenGap = tieBreak === "latency" ? EVEN_LATENCY_MS : EVEN_COST_USD;
	const isEven =
		firstValue === secondValue || Math.abs(firstValue - secondValue) < evenGap;
	if (isEven) return { ...qualities, winner: "even", reason: "even" };
	return {
		...qualities,
		winner: firstValue < secondValue ? "first" : "second",
		reason: tieBreak,
	};
}

export interface Duel {
	firstWins: CaseOutcome[];
	secondWins: CaseOutcome[];
	even: CaseOutcome[];
	/** Cases both contenders finished but the judge could not score; they count for neither. */
	notJudged: CaseOutcome[];
	/** Judged cases both contenders finished. */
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
	rule: ScoringRule,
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
			...decideCase(first, second, tieBreak, rule),
		});
	}
	const firstWins = outcomes.filter((outcome) => outcome.winner === "first");
	const secondWins = outcomes.filter((outcome) => outcome.winner === "second");
	const even = outcomes.filter((outcome) => outcome.winner === "even");
	const notJudged = outcomes.filter(
		(outcome) => outcome.winner === "not_judged",
	);
	const judgedCount = outcomes.length - notJudged.length;
	return {
		firstWins,
		secondWins,
		even,
		notJudged,
		shared: judgedCount,
		winRate: judgedCount
			? (firstWins.length + even.length / 2) / judgedCount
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
	rule: ScoringRule,
): Standing[] {
	const rows = contenders.map((contender, position) => {
		const rates = contenders
			.filter((other) => other.contender_id !== contender.contender_id)
			.map(
				(other) =>
					duel(
						cases,
						contender.contender_id,
						other.contender_id,
						tieBreak,
						rule,
					).winRate,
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
	rule: ScoringRule,
): Rivalry[] {
	return contenders.flatMap((first, position) =>
		contenders.slice(position + 1).flatMap((second) => {
			const result = duel(
				cases,
				first.contender_id,
				second.contender_id,
				tieBreak,
				rule,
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

/** The share of decided cases that the answer quality decided; the tie-break decided the rest. */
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
