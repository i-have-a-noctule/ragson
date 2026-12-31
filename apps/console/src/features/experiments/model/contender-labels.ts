import { indexLabelText } from "@/features/knowledge-bases";
import {
	ENRICHMENT_COPY,
	ENRICHMENT_ORDER,
	type StrategyDirectory,
	type StrategyName,
	strategyLabelOf,
	strategyUsesIndex,
} from "@/features/strategies";
import type { Contender, StrategyScorecard } from "./experiment-types";

/**
 * One marker shape per contender, in contender order, so a chart point, a grid head and a sentence
 * name the same contender with the same mark. The shapes come from the Geometric Shapes block,
 * which every system font draws, so a marker also works in plain text and hover text. An
 * experiment holds at most twelve contenders, one per shape.
 */
export const CONTENDER_MARKERS = [
	"●",
	"▲",
	"■",
	"◆",
	"▼",
	"★",
	"○",
	"△",
	"□",
	"◇",
	"▽",
	"☆",
] as const;

export type ContenderMarker = (typeof CONTENDER_MARKERS)[number];

export const markerAt = (position: number): ContenderMarker =>
	CONTENDER_MARKERS[position % CONTENDER_MARKERS.length] ??
	CONTENDER_MARKERS[0];

/** A saved name up to this length fits a grid head, a legend and a sentence as it is. */
export const SHORT_NAME_LIMIT = 28;

const architectureAndIndex = (
	strategy: StrategyName,
	indexId: string,
	directory: StrategyDirectory,
): string =>
	strategyUsesIndex(directory, strategy)
		? `${strategyLabelOf(directory, strategy)} · ${indexLabelText(indexId)}`
		: strategyLabelOf(directory, strategy);

/** The full name a contender was saved with; an older experiment gets its architecture and index. */
export function contenderLabel(
	contender: Contender,
	directory: StrategyDirectory,
): string {
	if (contender.name) return contender.name;
	return architectureAndIndex(
		contender.strategy,
		contender.index_id,
		directory,
	);
}

/**
 * The name a contender shows next to its marker: the saved name when it is short, else its
 * architecture and query techniques. The contender key and the hover text keep the full name.
 */
export function contenderShortLabel(
	contender: Contender,
	directory: StrategyDirectory,
): string {
	const name = contender.name?.trim();
	if (name && name.length <= SHORT_NAME_LIMIT) return name;
	return [
		strategyLabelOf(directory, contender.strategy),
		...ENRICHMENT_ORDER.filter(
			(technique) => contender.query_enrichment[technique],
		).map((technique) => ENRICHMENT_COPY[technique].label),
	].join(" + ");
}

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
		: architectureAndIndex(scorecard.strategy, scorecard.index_id, directory);
}

/**
 * The name each contender shows on every screen: its marker and its short label, for example
 * "▲ Simple + Rewrite". The marker tells apart two contenders with the same short label.
 */
export function contenderNamesOf(
	contenders: readonly Contender[],
	directory: StrategyDirectory,
): Map<string, string> {
	return new Map(
		contenders.map((contender, position) => [
			contender.contender_id,
			`${markerAt(position)} ${contenderShortLabel(contender, directory)}`,
		]),
	);
}
