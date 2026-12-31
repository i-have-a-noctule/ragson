import type { StrategyName, StrategyParameterCatalog } from "./strategy-types";

/** Every strategy the backend offers, in its catalog order, by name. */
export type StrategyDirectory = ReadonlyMap<
	StrategyName,
	StrategyParameterCatalog
>;

export const EMPTY_STRATEGY_DIRECTORY: StrategyDirectory = new Map();

export const strategyDirectoryOf = (
	catalogs: readonly StrategyParameterCatalog[],
): StrategyDirectory =>
	new Map(catalogs.map((catalog) => [catalog.strategy, catalog]));

/** False only for an architecture that reads the files of the knowledge base, such as Just grep. */
export const strategyUsesIndex = (
	directory: StrategyDirectory,
	strategy: StrategyName,
): boolean => directory.get(strategy)?.uses_index ?? true;

export const strategyLabelOf = (
	directory: StrategyDirectory,
	strategy: StrategyName,
) => directory.get(strategy)?.label ?? strategy;

export const strategyShortLabelOf = (
	directory: StrategyDirectory,
	strategy: StrategyName,
) => directory.get(strategy)?.short_label ?? strategy;

export const strategyNamesOf = (directory: StrategyDirectory) => [
	...directory.keys(),
];

export const listedStrategyOf = (
	directory: StrategyDirectory,
	candidate: string,
): StrategyName | undefined =>
	strategyNamesOf(directory).find((strategy) => strategy === candidate);
