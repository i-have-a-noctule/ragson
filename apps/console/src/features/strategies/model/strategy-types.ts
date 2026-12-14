import type { components } from "@/shared/api/schema.gen";

export type StrategyParameterCatalog =
	components["schemas"]["StrategyParameterCatalog"];
export type StrategyName = StrategyParameterCatalog["strategy"];
export type ParameterSpec = components["schemas"]["ParameterSpec"];
export type ParameterValue = ParameterSpec["default"];
export type PipelineStage = components["schemas"]["PipelineStageSpec"];

// A request sends only the changed parameters per strategy; the backend fills in the rest.
export type StrategyParameterOverrides = Partial<
	Record<StrategyName, Record<string, ParameterValue>>
>;

export type UnavailableStrategies = ReadonlyMap<StrategyName, string>;
