import type {
	ParameterSpec,
	ParameterValue,
	StrategyName,
	StrategyParameterCatalog,
	StrategyParameterOverrides,
} from './schemas';

const STORAGE_KEY = 'rag-arena.strategy-parameters.v1';

type StoredOverrides = Record<string, Record<string, unknown>>;

const isRecord = (candidate: unknown): candidate is Record<string, unknown> =>
	typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate);

function readStoredOverrides(): StoredOverrides {
	try {
		const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
		if (!isRecord(stored)) return {};
		return Object.fromEntries(
			Object.entries(stored).filter((entry): entry is [string, Record<string, unknown>] =>
				isRecord(entry[1]),
			),
		);
	} catch {
		return {};
	}
}

export function writeStoredOverrides(overrides: StrategyParameterOverrides): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
	} catch {
		// Storage can be blocked (private mode); the edits still apply until the page reloads.
	}
}

export function isWithinBounds(spec: ParameterSpec, candidate: number): boolean {
	const isWholeNumberWhenRequired = spec.type !== 'integer' || Number.isInteger(candidate);
	const respectsMinimum = spec.minimum === null || candidate >= spec.minimum;
	const respectsExclusiveMinimum = spec.exclusive_minimum === null || candidate > spec.exclusive_minimum;
	const respectsMaximum = spec.maximum === null || candidate <= spec.maximum;
	return (
		Number.isFinite(candidate) &&
		isWholeNumberWhenRequired &&
		respectsMinimum &&
		respectsExclusiveMinimum &&
		respectsMaximum
	);
}

function isValidValue(spec: ParameterSpec, candidate: unknown): candidate is ParameterValue {
	if (spec.type === 'boolean') return typeof candidate === 'boolean';
	return typeof candidate === 'number' && isWithinBounds(spec, candidate);
}

function sanitizeStrategyOverrides(
	catalog: StrategyParameterCatalog,
	stored: Record<string, unknown>,
): Record<string, ParameterValue> {
	const sanitized: Record<string, ParameterValue> = {};
	for (const spec of catalog.parameters) {
		const storedValue = stored[spec.name];
		const isMeaningfulOverride = isValidValue(spec, storedValue) && storedValue !== spec.default;
		if (isMeaningfulOverride) sanitized[spec.name] = storedValue;
	}
	return sanitized;
}

export function loadOverrides(catalogs: StrategyParameterCatalog[]): StrategyParameterOverrides {
	const stored = readStoredOverrides();
	const overrides: StrategyParameterOverrides = {};
	for (const catalog of catalogs) {
		const strategyOverrides = sanitizeStrategyOverrides(catalog, stored[catalog.strategy] ?? {});
		if (Object.keys(strategyOverrides).length) overrides[catalog.strategy] = strategyOverrides;
	}
	return overrides;
}

export function overridesForStrategies(
	overrides: StrategyParameterOverrides,
	strategies: StrategyName[],
): StrategyParameterOverrides {
	return Object.fromEntries(
		strategies.flatMap((strategy) => (overrides[strategy] ? [[strategy, overrides[strategy]]] : [])),
	);
}
