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
