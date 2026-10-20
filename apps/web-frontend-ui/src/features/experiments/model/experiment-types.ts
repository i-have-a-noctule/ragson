import type { ProviderSelections } from "@/features/providers";
import type {
	StrategyName,
	StrategyParameterOverrides,
	UnavailableStrategies,
} from "@/features/strategies";
import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type Experiment = Schemas["Experiment"];
export type ExperimentSummary = Schemas["ExperimentSummary"];
export type ExperimentComparison = Schemas["ExperimentComparison"];
export type ExperimentSubmission = Schemas["ExperimentSubmission"];
export type ScorecardDifference = Schemas["ScorecardDifference"];
export type StrategyScorecard = Schemas["StrategyScorecard"];
export type MetricSummary = Schemas["MetricSummary"];
export type EvaluationCase = Schemas["EvaluationCase"];
export type EvaluationCaseResult = Schemas["EvaluationCaseResult"];
export type StrategyRun = Schemas["StrategyRun"];
export type JobStatus = Schemas["JobStatus"];
export type RunStatus = Schemas["RunStatus"];

// The request sends only the changed strategy parameters; the backend fills in the rest.
export type ExperimentRequest = Omit<
	Schemas["ExperimentRequest"],
	"parameters"
> & {
	parameters: StrategyParameterOverrides;
};

export interface ExperimentDraft {
	name: string;
	knowledgeBaseId: string | null;
	datasetId: string | null;
	strategies: ReadonlySet<StrategyName>;
	unavailableStrategies: UnavailableStrategies;
	baselineStrategy: StrategyName | null;
	indexIds: string[];
	providers: ProviderSelections;
}

export type ExperimentRequestRead =
	| { ok: true; request: ExperimentRequest }
	| { ok: false; message: string };

export interface CaseVerdictRow {
	case: EvaluationCase;
	category?: string | null;
	runs: StrategyRun[];
}
