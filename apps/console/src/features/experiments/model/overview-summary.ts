import { formatSeconds } from "@/shared/lib/format";
import type { ContenderOutcome, Verdict } from "./experiment-types";
import { formatCostPer100, outcomeOf, tooCloseLeaders } from "./verdict";

/** The one recommendation of an experiment, and the contender it is weighed against. */
export interface Recommendation {
	pick: ContenderOutcome;
	rival: ContenderOutcome | null;
	/** The lead of the pick is larger than the margin of error. */
	isClear: boolean;
	/** False when only taste decides: one of the two answers better, the other is faster or cheaper. */
	isPick: boolean;
}

// The report scales each measure between the best and the worst contender. With two contenders every
// gap, small or large, becomes the full scale, so its balance says nothing unless one leads on all.
const FEWEST_CONTENDERS_FOR_A_BALANCE = 3;

/** The clear winner, else the best balance of quality, speed and cost of the report. */
export function recommendationOf(verdict: Verdict): Recommendation | null {
	const scored = verdict.rows.filter((row) => row.quality !== null);
	const [first] = scored;
	if (!first) return null;
	const winner = outcomeOf(verdict, verdict.best_contender_id);
	const leaders = tooCloseLeaders(verdict) ?? [];
	const pick =
		winner ?? outcomeOf(verdict, verdict.balanced_contender_id) ?? first;
	const rivals = winner ? scored : [...leaders, ...scored];
	const leadsOnAll = [
		first.contender_id,
		verdict.fastest_contender_id,
		verdict.cheapest_contender_id,
	].every((leaderId) => leaderId === null || leaderId === pick.contender_id);
	return {
		pick,
		rival: rivals.find((row) => row !== pick) ?? null,
		isClear: winner !== null,
		isPick:
			winner !== null ||
			leadsOnAll ||
			verdict.rows.length >= FEWEST_CONTENDERS_FOR_A_BALANCE,
	};
}

export type StandoutId =
	"pick" | "most_right" | "fast_cheap" | "fast" | "cheap";

export interface Standout {
	id: StandoutId;
	label: string;
	outcome: ContenderOutcome;
	text: string;
}

const rightText = (outcome: ContenderOutcome) =>
	`${outcome.right_answers} of ${outcome.question_count} right`;

/** Who is best at what: the recommendation first, then each contender that leads on one thing. */
export function standoutsOf(
	verdict: Verdict,
	{ pick, isClear, isPick }: Recommendation,
	estimatedIds: ReadonlySet<string>,
): Standout[] {
	const mostRight = verdict.rows.reduce(
		(best, row) => (row.right_answers > best.right_answers ? row : best),
		pick,
	);
	const fastest = outcomeOf(verdict, verdict.fastest_contender_id);
	const cheapest = outcomeOf(verdict, verdict.cheapest_contender_id);
	const wait =
		fastest?.latency_ms != null ? formatSeconds(fastest.latency_ms) : null;
	const price =
		cheapest?.cost_usd != null
			? formatCostPer100(
					cheapest.cost_usd,
					estimatedIds.has(cheapest.contender_id),
				)
			: null;
	const standouts: Standout[] = isPick
		? [
				{
					id: "pick",
					label: isClear ? "Best answers" : "Best balance",
					outcome: pick,
					text: rightText(pick),
				},
			]
		: [];
	if (mostRight !== pick || !isPick)
		standouts.push({
			id: "most_right",
			label: "Most right answers",
			outcome: mostRight,
			text: isClear
				? rightText(mostRight)
				: `${rightText(mostRight)}, a small lead`,
		});
	if (fastest && fastest === cheapest && wait && price)
		return [
			...standouts,
			{
				id: "fast_cheap",
				label: "Fastest and cheapest",
				outcome: fastest,
				text: `${wait} an answer, ${price} for 100`,
			},
		];
	if (fastest && wait)
		standouts.push({
			id: "fast",
			label: "Fastest",
			outcome: fastest,
			text: `${wait} for one answer`,
		});
	if (cheapest && price)
		standouts.push({
			id: "cheap",
			label: estimatedIds.size > 0 ? "Cheapest at API price" : "Cheapest",
			outcome: cheapest,
			text: `${price} for 100 answers`,
		});
	return standouts;
}

const PERCENT = 100;
const SAME_MARGIN = 0.05;
const TIMES_FROM = 1.95;

/** "costs 95% more" or "takes 3.1 times as long"; null when the two are about the same. */
function priceWords(
	value: number | null | undefined,
	reference: number | null | undefined,
	words: { verb: string; times: string; more: string },
): string | null {
	if (value == null || !reference) return null;
	const ratio = value / reference;
	if (ratio < 1 + SAME_MARGIN) return null;
	return ratio >= TIMES_FROM
		? `${words.verb} ${ratio.toFixed(1)} times as ${words.times}`
		: `${words.verb} ${Math.round((ratio - 1) * PERCENT)}% ${words.more}`;
}

/** Why this contender and not the other one, in at most two short sentences. */
export function reasonOf(
	{ pick, rival, isClear }: Recommendation,
	nameOf: (contenderId: string) => string,
): string | null {
	if (!rival) return null;
	const pickName = nameOf(pick.contender_id);
	if (isClear)
		return `${pickName} gives the best answers, and its lead is clear.`;
	const price =
		priceWords(rival.cost_usd, pick.cost_usd, {
			verb: "costs",
			times: "much",
			more: "more",
		}) ??
		priceWords(rival.latency_ms, pick.latency_ms, {
			verb: "takes",
			times: "long",
			more: "longer",
		});
	const rivalName = nameOf(rival.contender_id);
	const more = rival.right_answers - pick.right_answers;
	const lead =
		more > 0
			? `${rivalName} got ${more} more right than ${pickName}, but that lead is too small to trust`
			: `${pickName} and ${rivalName} are too close to call`;
	return price ? `${lead}, and ${rivalName} ${price}.` : `${lead}.`;
}

export interface OverviewColumn {
	id: "right" | "wait" | "price";
	label: string;
	valueOf: (outcome: ContenderOutcome) => number | null;
	textOf: (outcome: ContenderOutcome) => string;
	/** The value that fills a bar. */
	full: number;
	/** Every contender with the best value of the column. */
	bestIds: ReadonlySet<string>;
}

const NOT_REPORTED = "Not reported";

/** The three things to compare; a time or a cost that no contender reports gets no column. */
export function overviewColumnsOf(
	verdict: Verdict,
	estimatedIds: ReadonlySet<string>,
): OverviewColumn[] {
	const columnOf = (
		facts: Pick<OverviewColumn, "id" | "label" | "valueOf" | "textOf">,
		direction: "higher" | "lower",
		full?: number,
	): OverviewColumn => {
		const values = verdict.rows.flatMap((row) => facts.valueOf(row) ?? []);
		const best =
			direction === "higher" ? Math.max(...values) : Math.min(...values);
		return {
			...facts,
			full: full ?? Math.max(...values, 0),
			bestIds: new Set(
				verdict.rows
					.filter((row) => facts.valueOf(row) === best)
					.map((row) => row.contender_id),
			),
		};
	};
	return [
		columnOf(
			{
				id: "right",
				label: "Right answers",
				valueOf: (row) => row.right_answers,
				textOf: (row) => `${row.right_answers} of ${row.question_count}`,
			},
			"higher",
			Math.max(...verdict.rows.map((row) => row.question_count), 0),
		),
		columnOf(
			{
				id: "wait",
				label: "Wait for one answer",
				valueOf: (row) => row.latency_ms,
				textOf: (row) =>
					row.latency_ms === null
						? NOT_REPORTED
						: formatSeconds(row.latency_ms),
			},
			"lower",
		),
		columnOf(
			{
				id: "price",
				label: "Price of 100 answers",
				valueOf: (row) => row.cost_usd,
				textOf: (row) =>
					row.cost_usd === null
						? NOT_REPORTED
						: formatCostPer100(
								row.cost_usd,
								estimatedIds.has(row.contender_id),
							),
			},
			"lower",
		),
	].filter((column) => column.bestIds.size > 0);
}
