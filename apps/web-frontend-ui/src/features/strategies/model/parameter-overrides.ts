import { z } from "zod";

import type {
	ParameterSpec,
	ParameterValue,
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from "./strategy-types";

export const PARAMETER_OVERRIDES_STORAGE_KEY =
	"rag-arena.strategy-parameters.v1";

export const storedOverridesSchema = z.record(
	z.string(),
	z.record(z.string(), z.unknown()),
);
export type StoredOverrides = z.infer<typeof storedOverridesSchema>;

export function isWithinBounds(
	spec: ParameterSpec,
	candidate: number,
): boolean {
	const isWholeNumberWhenRequired =
		spec.type !== "integer" || Number.isInteger(candidate);
	const respectsMinimum = spec.minimum == null || candidate >= spec.minimum;
	const respectsExclusiveMinimum =
		spec.exclusive_minimum == null || candidate > spec.exclusive_minimum;
	const respectsMaximum = spec.maximum == null || candidate <= spec.maximum;
	return (
		Number.isFinite(candidate) &&
		isWholeNumberWhenRequired &&
		respectsMinimum &&
		respectsExclusiveMinimum &&
		respectsMaximum
	);
}

function isValidValue(
	spec: ParameterSpec,
	candidate: unknown,
): candidate is ParameterValue {
	if (spec.type === "boolean") return typeof candidate === "boolean";
	return typeof candidate === "number" && isWithinBounds(spec, candidate);
}

function sanitizeStrategyOverrides(
	catalog: StrategyParameterCatalog,
	stored: Record<string, unknown>,
): Record<string, ParameterValue> {
	const sanitized: Record<string, ParameterValue> = {};
	for (const spec of catalog.parameters) {
		const storedValue = stored[spec.name];
		const isMeaningfulOverride =
			isValidValue(spec, storedValue) && storedValue !== spec.default;
		if (isMeaningfulOverride) sanitized[spec.name] = storedValue;
	}
	return sanitized;
}

export function sanitizeOverrides(
	stored: StoredOverrides,
	catalogs: StrategyParameterCatalog[],
): StrategyParameterOverrides {
	const overrides: StrategyParameterOverrides = {};
	for (const catalog of catalogs) {
		const strategyOverrides = sanitizeStrategyOverrides(
			catalog,
			stored[catalog.strategy] ?? {},
		);
		if (Object.keys(strategyOverrides).length) {
			overrides[catalog.strategy] = strategyOverrides;
		}
	}
	return overrides;
}

export function overridesForStrategies(
	overrides: StrategyParameterOverrides,
	strategies: StrategyName[],
): StrategyParameterOverrides {
	const selected: StrategyParameterOverrides = {};
	for (const strategy of strategies) {
		const strategyOverrides = overrides[strategy];
		if (strategyOverrides) selected[strategy] = strategyOverrides;
	}
	return selected;
}

export function withoutStrategy(
	overrides: StrategyParameterOverrides,
	strategy: StrategyName,
): StrategyParameterOverrides {
	const { [strategy]: _removed, ...otherStrategies } = overrides;
	return otherStrategies;
}

export function withoutParameter(
	overrides: StrategyParameterOverrides,
	strategy: StrategyName,
	parameterName: string,
): StrategyParameterOverrides {
	const { [parameterName]: _removed, ...remaining } = overrides[strategy] ?? {};
	const otherStrategies = withoutStrategy(overrides, strategy);
	return Object.keys(remaining).length
		? { ...otherStrategies, [strategy]: remaining }
		: otherStrategies;
}

export const changedCountOf = (
	overrides: StrategyParameterOverrides,
	strategy: StrategyName,
) => Object.keys(overrides[strategy] ?? {}).length;
