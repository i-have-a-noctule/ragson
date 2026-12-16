import type { EvaluatorChoice } from "@/features/evaluators";
import type { ProviderSelections } from "@/features/providers";
import type {
	StrategyParameterOverrides,
	UnavailableStrategies,
} from "@/features/strategies";
import type { components } from "@/shared/api/schema.gen";
import type { ContenderDraft } from "./contender-draft";
import type { EnrichmentDraft } from "./query-enrichment-draft";

type Schemas = components["schemas"];

export type Experiment = Schemas["Experiment"];
export type ExperimentSummary = Schemas["ExperimentSummary"];
export type ExperimentComparison = Schemas["ExperimentComparison"];
export type ExperimentSubmission = Schemas["ExperimentSubmission"];
export type ExecutionDefaults = Schemas["ExecutionDefaults"];
export type ScorecardDifference = Schemas["ScorecardDifference"];
export type StrategyScorecard = Schemas["StrategyScorecard"];
export type MetricSummary = Schemas["MetricSummary"];
export type JudgeProvenance = Schemas["JudgeProvenance"];
export type ScoringSwitches = Schemas["ScoringSwitches"];
export type RescoreRequest = Schemas["RescoreRequest"];
export type StoreProvenance = Schemas["StoreProvenance"];
export type LatencyStage = Extract<
	keyof NonNullable<StrategyScorecard["stage_latency"]>,
	string
>;
export type ScorecardMetric = Extract<
	keyof StrategyScorecard["metrics"],
	string
>;
export type EvaluationCase = Schemas["EvaluationCase"];
export type EvaluationCaseResult = Schemas["EvaluationCaseResult"];
export type StrategyRun = Schemas["StrategyRun"];
export type RAGResult = Schemas["RAGResult"];
export type ConceptFilter = Schemas["ConceptFilter"];
export type TrustTier = ConceptFilter["trust_tiers"][number];
export type RunAudit = Schemas["RunAudit"];
export type AuditStage = Schemas["AuditStage"];
export type AuditStageKind = AuditStage["kind"];
export type AuditPassage = Schemas["AuditPassage"];
export type AuditDropReason = Schemas["AuditDrop"]["reason"];
export type SentPrompt = Schemas["SentPrompt"];
export type JobStatus = Schemas["JobStatus"];
export type RunStatus = Schemas["RunStatus"];

export type Contender = Schemas["Contender"];

export type ExperimentReport = Schemas["ExperimentReport"];
export type DuelReport = Schemas["DuelReport"];
export type CaseOutcome = Schemas["CaseOutcome"];
export type ContenderOutcome = Schemas["ContenderOutcome"];
export type Verdict = Schemas["Verdict"];
export type Standing = Schemas["Standing"];
export type RivalrySummary = Schemas["RivalrySummary"];
export type EvenBand = Schemas["EvenBand"];
export type QualityFrontier = Schemas["QualityFrontier"];
export type FrontierPoint = Schemas["FrontierPoint"];
export type FrontierStep = Schemas["FrontierStep"];
export type RunProgress = Schemas["RunProgress"];
export type TieBreak = Schemas["TieBreak"];
export type PriceAxis = Schemas["PriceAxis"];
export type ScoringRule = Schemas["ScoringRule"];

/** The row contender of a win-rate cell, then its column contender. */
export interface DuelPairing {
	firstContenderId: string;
	secondContenderId: string;
}

// Each contender sends only its changed strategy parameters and enrichment settings; the backend
// fills in the rest.
export type ContenderRequest = Omit<
	Schemas["ContenderRequest"],
	"parameters" | "query_enrichment"
> & {
	parameters: StrategyParameterOverrides;
	query_enrichment: EnrichmentDraft;
};

export type ExperimentRequest = Omit<
	Schemas["ExperimentRequest"],
	"contenders" | "case_ids" | "max_concurrent_runs"
> & {
	max_concurrent_runs?: number;
	contenders: ContenderRequest[];
};

export interface ExperimentDraft {
	name: string;
	knowledgeBaseId: string | null;
	testsetId: string | null;
	contenders: ContenderDraft[];
	unavailableStrategies: UnavailableStrategies;
	providers: ProviderSelections;
	/** Runs at the same time; null keeps the server default. */
	maxConcurrentRuns: number | null;
	/** Attempts per model call; null keeps the default of the Models screen. */
	providerMaxAttempts: number | null;
	/** The evaluators that score every answer of every contender. */
	evaluators: EvaluatorChoice[];
	/** The scoring that costs calls; a switch that is off skips them. */
	scoring: ScoringSwitches;
}

export type ExperimentRequestRead =
	| { ok: true; request: ExperimentRequest }
	| { ok: false; message: string };

export interface CaseVerdictRow {
	case: EvaluationCase;
	category?: string | null;
	runs: StrategyRun[];
}
