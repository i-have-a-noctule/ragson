import type {
	StrategyParameterCatalog,
	UnavailableStrategies,
} from "./strategy-types";

export const NO_UNAVAILABLE_STRATEGIES: UnavailableStrategies = new Map();

const UNAVAILABLE_FALLBACK_REASON =
	"Unavailable with the current infrastructure.";

export function unavailableStrategiesOf(
	catalogs: StrategyParameterCatalog[],
): UnavailableStrategies {
	return new Map(
		catalogs
			.filter((catalog) => !catalog.available)
			.map((catalog) => [
				catalog.strategy,
				catalog.unavailable_reason ?? UNAVAILABLE_FALLBACK_REASON,
			]),
	);
}
