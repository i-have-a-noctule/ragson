import { useQuery } from "@tanstack/react-query";

import { parameterCatalogQueryOptions } from "../api/strategy-queries";
import {
	EMPTY_STRATEGY_DIRECTORY,
	type StrategyDirectory,
	strategyDirectoryOf,
} from "../model/strategy-directory";

export function useStrategyDirectory(): StrategyDirectory {
	const directoryQuery = useQuery({
		...parameterCatalogQueryOptions(),
		select: strategyDirectoryOf,
	});
	return directoryQuery.data ?? EMPTY_STRATEGY_DIRECTORY;
}
