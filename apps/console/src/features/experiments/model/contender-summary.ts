import { type ContenderMarker, markerAt } from "./contender-labels";
import type { ExperimentSummary } from "./experiment-types";

export interface ContendersSummary {
	/** One marker per contender, in contender order: the same marks the result screen uses. */
	markers: ContenderMarker[];
	/** Every contender by its marker and full name, for the hover text and for sorting. */
	text: string;
}

/**
 * The contenders of a saved experiment, by the names that say what each one changed. An experiment
 * saved before the list carried names falls back to its architecture labels.
 */
export function contendersSummary(
	experiment: Pick<ExperimentSummary, "contender_names" | "strategies">,
	architectureLabel: (
		strategy: ExperimentSummary["strategies"][number],
	) => string,
): ContendersSummary {
	const names =
		experiment.contender_names.length > 0
			? experiment.contender_names
			: experiment.strategies.map(architectureLabel);
	const markers = names.map((_, position) => markerAt(position));
	return {
		markers,
		text: names
			.map((name, position) => `${markers[position]} ${name}`)
			.join(", "),
	};
}
