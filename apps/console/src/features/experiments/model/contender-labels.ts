import { type StrategyDirectory, strategyLabelOf } from "@/features/strategies";
import type { Contender, StrategyScorecard } from "./experiment-types";

/** The name a contender was saved with; an older experiment gets its architecture and index. */
export function contenderLabel(
	contender: Contender,
	directory: StrategyDirectory,
): string {
	if (contender.name) return contender.name;
	return `${strategyLabelOf(directory, contender.strategy)} · ${contender.index_id}`;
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
		: `${strategyLabelOf(directory, scorecard.strategy)} · ${scorecard.index_id}`;
}

/** The label of each contender, with a counter added when two contenders share one. */
export function contenderNamesOf(
	contenders: readonly Contender[],
	directory: StrategyDirectory,
): Map<string, string> {
	const seen = new Map<string, number>();
	return new Map(
		contenders.map((contender) => {
			const label = contenderLabel(contender, directory);
			const count = (seen.get(label) ?? 0) + 1;
			seen.set(label, count);
			return [
				contender.contender_id,
				count === 1 ? label : `${label} (${count})`,
			];
		}),
	);
}
