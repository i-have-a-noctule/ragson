import type { ProviderProvenance, ProviderSelections } from '../providers/schemas';
import type { UnavailableStrategies } from '../strategies';
import type {
	EvaluationCase,
	JobStatus,
	StrategyName,
	StrategyParameterOverrides,
	StrategyRun,
	StrategyScorecard,
} from '../schemas';

export interface ExperimentRequest {
	name: string;
	dataset_id: string;
	knowledge_base_id: string;
	strategies: StrategyName[];
	index_ids: string[];
	providers: ProviderSelections;
	parameters: StrategyParameterOverrides;
	baseline_strategy: StrategyName | null;
}

export interface ExperimentSubmission {
	experiment_id: string;
	name: string;
	status: JobStatus;
	status_url: string;
}

export interface ExperimentCaseResult {
	case: EvaluationCase;
	category: string | null;
	runs: StrategyRun[];
}

export interface Experiment {
	experiment_id: string;
	name: string;
	dataset_id: string;
	dataset_name: string;
	knowledge_base_id: string;
	strategies: StrategyName[];
	index_ids: string[];
	baseline_strategy: StrategyName;
	correctness_judge_configured: boolean;
	cases: ExperimentCaseResult[];
	providers_used?: ProviderProvenance[];
	status: JobStatus;
	scorecards: StrategyScorecard[];
	created_at: string;
	started_at: string | null;
	finished_at: string | null;
}

export interface ExperimentSummary {
	experiment_id: string;
	name: string;
	dataset_id: string;
	dataset_name: string | null;
	knowledge_base_id: string | null;
	strategies: StrategyName[];
	status: JobStatus;
	created_at: string;
	finished_at: string | null;
}

export interface ScorecardDifference {
	strategy: StrategyName;
	index_id: string;
	metric_deltas: Record<string, number>;
}

export interface ExperimentComparison {
	baseline: ExperimentSummary;
	comparison: ExperimentSummary;
	scorecard_differences: ScorecardDifference[];
}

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

export type ExperimentRequestRead = { ok: true; request: ExperimentRequest } | { ok: false; message: string };
