import type {
	EvaluationCaseResult,
	Experiment,
	ScoringRule,
	StrategyRun,
} from "./experiment-types";
import { verdictOf } from "./question-inspector";

export type WallPhase =
	| "queued"
	| "running"
	| "right"
	| "wrong"
	| "not_judged"
	| "failed"
	| "cancelled";

export const WALL_PHASE_LABELS: Record<WallPhase, string> = {
	queued: "Waiting",
	running: "Answering",
	right: "Right",
	wrong: "Wrong",
	not_judged: "Not judged",
	failed: "Failed",
	cancelled: "Did not run",
};

export interface WallRow {
	contenderId: string;
	/** One phase for each question, in test set order. */
	phases: WallPhase[];
	right: number;
	finished: number;
}

const SETTLED: ReadonlySet<WallPhase> = new Set([
	"right",
	"wrong",
	"not_judged",
	"failed",
]);

export const isSettled = (phase: WallPhase | undefined) =>
	phase !== undefined && SETTLED.has(phase);

export function wallPhaseOf(
	run: StrategyRun | undefined,
	rule: ScoringRule,
): WallPhase {
	if (run?.status === "running") return "running";
	if (run?.status === "cancelled") return "cancelled";
	const verdict = verdictOf(run, rule);
	if (verdict === "pending") return "queued";
	return verdict === "correct" ? "right" : verdict;
}

export const runOfContender = (
	caseResult: EvaluationCaseResult | undefined,
	contenderId: string,
) => caseResult?.runs.find((run) => run.contender_id === contenderId);

export const wallRowsOf = (
	experiment: Pick<Experiment, "contenders" | "cases">,
	rule: ScoringRule,
): WallRow[] =>
	experiment.contenders.map(({ contender_id: contenderId }) => {
		const phases = experiment.cases.map((caseResult) =>
			wallPhaseOf(runOfContender(caseResult, contenderId), rule),
		);
		return {
			contenderId,
			phases,
			right: phases.filter((phase) => phase === "right").length,
			finished: phases.filter(isSettled).length,
		};
	});

const isShared = (rows: readonly WallRow[], position: number) =>
	rows.every((row) => isSettled(row.phases[position]));

/** The last question that every contender finished, else the first question. */
export function latestSharedQuestion(rows: readonly WallRow[]): number {
	const count = rows[0]?.phases.length ?? 0;
	for (let position = count - 1; position >= 0; position--)
		if (isShared(rows, position)) return position;
	return 0;
}

/** Question positions with the fewest right answers first; equal ones keep the test set order. */
export function hardestFirst(rows: readonly WallRow[]): number[] {
	const positions = (rows[0]?.phases ?? []).map((_, position) => position);
	const rightAt = (position: number) =>
		rows.filter((row) => row.phases[position] === "right").length;
	return positions.sort((first, second) => rightAt(first) - rightAt(second));
}

/** Runs of questions with the same count of right answers, in the hardest-first order. */
export function difficultyGroupsOf(
	rows: readonly WallRow[],
): { right: number; count: number }[] {
	const counts = Array.from({ length: rows.length + 1 }, () => 0);
	for (const position of hardestFirst(rows)) {
		const right = rows.filter((row) => row.phases[position] === "right").length;
		counts[right] = (counts[right] ?? 0) + 1;
	}
	return counts.flatMap((count, right) =>
		count > 0 ? [{ right, count }] : [],
	);
}

const FEWEST_SHARED_QUESTIONS = 10;

/** Who is ahead, on the questions that every contender finished, always worded as provisional. */
export function standingText(
	rows: readonly WallRow[],
	nameOf: (contenderId: string) => string,
): string {
	const count = rows[0]?.phases.length ?? 0;
	const shared = Array.from(
		{ length: count },
		(_, position) => position,
	).filter((position) => isShared(rows, position));
	if (rows.length < 2)
		return `${rows[0]?.right ?? 0} right of ${rows[0]?.finished ?? 0} so far.`;
	if (shared.length < Math.min(FEWEST_SHARED_QUESTIONS, count))
		return `Too early to say who is ahead: every contender finished ${shared.length} of ${count} questions.`;
	const standings = rows
		.map((row) => ({
			contenderId: row.contenderId,
			right: shared.filter((position) => row.phases[position] === "right")
				.length,
		}))
		.sort((first, second) => second.right - first.right);
	const most = standings[0]?.right ?? 0;
	const leaders = standings.filter(({ right }) => right === most);
	const score = `${most} of ${shared.length} right`;
	return leaders.length === 1 && leaders[0]
		? `${nameOf(leaders[0].contenderId)} is ahead so far with ${score}. This can still change.`
		: `${leaders.length} contenders share the lead with ${score}. This can still change.`;
}

/** "Answering questions 12 to 14 of 40", from the runs that are in progress. */
export function progressTitle(rows: readonly WallRow[]): string {
	const count = rows[0]?.phases.length ?? 0;
	const active = rows
		.flatMap((row) =>
			row.phases.map((phase, position) =>
				phase === "running" ? position + 1 : 0,
			),
		)
		.filter((position) => position > 0);
	if (active.length === 0) return "Waiting for the first answers";
	const [from, to] = [Math.min(...active), Math.max(...active)];
	return from === to
		? `Answering question ${from} of ${count}`
		: `Answering questions ${from} to ${to} of ${count}`;
}

const FEWEST_RUNS_FOR_AN_ESTIMATE = 5;

/** The time left if the rest goes as fast as the runs so far; null while that is only a guess. */
export function timeLeftMs(
	elapsedMs: number,
	finishedRuns: number,
	totalRuns: number,
): number | null {
	if (finishedRuns < FEWEST_RUNS_FOR_AN_ESTIMATE || elapsedMs <= 0) return null;
	return (elapsedMs / finishedRuns) * Math.max(0, totalRuns - finishedRuns);
}

const SECOND_MS = 1000;
const MINUTE_SECONDS = 60;
const SHOWN_IN_SECONDS_BELOW = 90;
const ROUND_TO_SECONDS = 10;

export function durationText(milliseconds: number): string {
	const seconds = milliseconds / SECOND_MS;
	if (seconds < SHOWN_IN_SECONDS_BELOW)
		return `${Math.max(1, Math.ceil(seconds / ROUND_TO_SECONDS)) * ROUND_TO_SECONDS} s`;
	return `${Math.round(seconds / MINUTE_SECONDS)} min`;
}

/** What the finished answers and their judge calls cost so far; null when nothing reports a cost. */
export function costSoFar(
	cases: readonly EvaluationCaseResult[],
): number | null {
	const costs = cases
		.flatMap((caseResult) => caseResult.runs)
		.flatMap((run) => [
			run.result?.token_usage.cost_usd,
			run.evaluation?.judge_usage?.cost_usd,
		])
		.filter((cost) => cost != null);
	return costs.length === 0
		? null
		: costs.reduce((total, cost) => total + cost, 0);
}

/** A first run, not a re-score: a re-score keeps the time at which the runs finished. */
export const isFirstRun = (
	experiment: Pick<Experiment, "status" | "finished_at">,
) =>
	(experiment.status === "pending" || experiment.status === "running") &&
	!experiment.finished_at;
