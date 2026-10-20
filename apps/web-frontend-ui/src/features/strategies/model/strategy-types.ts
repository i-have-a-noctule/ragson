import type { components } from "@/shared/api/schema.gen";

export type StrategyParameterCatalog =
	components["schemas"]["StrategyParameterCatalog"];
export type StrategyName = StrategyParameterCatalog["strategy"];
export type ParameterSpec = components["schemas"]["ParameterSpec"];
export type ParameterValue = ParameterSpec["default"];

// A request sends only the changed parameters per strategy; the backend fills in the rest.
export type StrategyParameterOverrides = Partial<
	Record<StrategyName, Record<string, ParameterValue>>
>;

export interface StrategyInfo {
	id: StrategyName;
	label: string;
	shortLabel: string;
	pipeline: string;
	description: string;
}

export type UnavailableStrategies = ReadonlyMap<StrategyName, string>;
