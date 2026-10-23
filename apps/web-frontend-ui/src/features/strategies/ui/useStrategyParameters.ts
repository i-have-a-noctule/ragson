import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";

import { storedValue, useStoredValue } from "@/shared/lib/stored-value";
import { parameterCatalogQueryOptions } from "../api/strategy-queries";
import {
	overridesForStrategies,
	PARAMETER_OVERRIDES_STORAGE_KEY,
	sanitizeOverrides,
	storedOverridesSchema,
	withoutParameter,
} from "../model/parameter-overrides";
import {
	NO_UNAVAILABLE_STRATEGIES,
	unavailableStrategiesOf,
} from "../model/strategy-catalog";
import type {
	StrategyName,
	StrategyParameterOverrides,
} from "../model/strategy-types";

const NO_OVERRIDES: StrategyParameterOverrides = {};

const storedOverrides = storedValue(
	PARAMETER_OVERRIDES_STORAGE_KEY,
	storedOverridesSchema,
	{},
);

// The changes ledger lives in the context column, so its resets bump this counter to remount the rows with the stored values.
let resetGeneration = 0;
const resetListeners = new Set<() => void>();
const subscribeToResets = (onReset: () => void) => {
	resetListeners.add(onReset);
	return () => resetListeners.delete(onReset);
};
const readResetGeneration = () => resetGeneration;

function writeAndRemount(nextOverrides: StrategyParameterOverrides) {
	storedOverrides.write(nextOverrides);
	resetGeneration += 1;
	for (const onReset of resetListeners) onReset();
}

export function useStrategyParameters() {
	const catalogQuery = useQuery(parameterCatalogQueryOptions());
	const stored = useStoredValue(storedOverrides);
	const generation = useSyncExternalStore(
		subscribeToResets,
		readResetGeneration,
		readResetGeneration,
	);
	const catalogs = catalogQuery.data;

	const overrides = useMemo(
		() => (catalogs ? sanitizeOverrides(stored, catalogs) : NO_OVERRIDES),
		[stored, catalogs],
	);
	const unavailableStrategies = useMemo(
		() =>
			catalogs ? unavailableStrategiesOf(catalogs) : NO_UNAVAILABLE_STRATEGIES,
		[catalogs],
	);

	const storeOverrides = useCallback(
		(nextOverrides: StrategyParameterOverrides) =>
			storedOverrides.write(nextOverrides),
		[],
	);

	const resetAll = useCallback(() => writeAndRemount({}), []);

	const restoreParameter = useCallback(
		(strategy: StrategyName, parameterName: string) =>
			writeAndRemount(withoutParameter(overrides, strategy, parameterName)),
		[overrides],
	);

	const parameterOverridesFor = useCallback(
		(strategies: StrategyName[]) =>
			overridesForStrategies(overrides, strategies),
		[overrides],
	);

	const isStrategyCustomized = useCallback(
		(strategy: StrategyName) => Boolean(overrides[strategy]),
		[overrides],
	);

	return {
		catalogQuery,
		unavailableStrategies,
		overrides,
		resetGeneration: generation,
		storeOverrides,
		resetAll,
		restoreParameter,
		parameterOverridesFor,
		isStrategyCustomized,
	};
}
