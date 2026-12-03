import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { storedValue, useStoredValue } from "@/shared/lib/stored-value";
import { parameterCatalogQueryOptions } from "../api/strategy-queries";
import {
	overridesForStrategies,
	PARAMETER_OVERRIDES_STORAGE_KEY,
	sanitizeOverrides,
	storedOverridesSchema,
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

export function useStrategyParameters() {
	const catalogQuery = useQuery(parameterCatalogQueryOptions());
	const stored = useStoredValue(storedOverrides);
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

	const parameterOverridesFor = useCallback(
		(strategies: StrategyName[]) =>
			overridesForStrategies(overrides, strategies),
		[overrides],
	);

	return {
		catalogQuery,
		unavailableStrategies,
		overrides,
		storeOverrides,
		parameterOverridesFor,
	};
}
