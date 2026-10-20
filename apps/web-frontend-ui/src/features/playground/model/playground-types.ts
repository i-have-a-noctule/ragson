import type { ProviderSelections } from "@/features/providers";
import type {
	StrategyName,
	StrategyParameterOverrides,
	UnavailableStrategies,
} from "@/features/strategies";
import type { components } from "@/shared/api/schema.gen";

type Schemas = components["schemas"];

export type { StrategyName, StrategyParameterOverrides };
export type RAGResult = Schemas["RAGResult"];
export type RetrievedChunk = Schemas["RetrievedChunk"];
export type TraceStep = Schemas["TraceStep"];
export type StrategyRun = Schemas["StrategyRun"];
export type RunStatus = Schemas["RunStatus"];
export type JobStatus = Schemas["JobStatus"];
export type BatchJobSnapshot = Schemas["BatchJobSnapshot"];
export type BatchSubmission = Schemas["BatchSubmission"];
export type ExecutionRecord = Schemas["ExecutionRecord"];
export type ExecutionSummary = Schemas["ExecutionSummary"];
export type ExecutionKind = ExecutionSummary["kind"];
export type AnswerEvaluation = Schemas["AnswerEvaluation"];
export type GateResult = Schemas["GateResult"];
export type GateName = GateResult["name"];
export type GateStatus = GateResult["status"];
export type ReferenceFreeMetric = Schemas["SignalCalibration"]["metric"];

// The request sends only the changed strategy parameters; the backend fills in the rest.
export type BatchRequest = Omit<Schemas["BatchRequest"], "parameters"> & {
	parameters: StrategyParameterOverrides;
};

export type LatencyComponent =
	| "query_embedding"
	| "vector_search"
	| "document_fetch"
	| "lexical_scoring"
	| "graph_traversal"
	| "candidate_ranking"
	| "query_rewriting"
	| "reranking"
	| "agent_reasoning"
	| "answer_generation";

export interface RunView {
	query: string;
	strategies: StrategyName[];
	indexIds: string[];
	indexDescriptions: Record<string, string>;
	settingsLine: string;
	snapshot: BatchJobSnapshot | null;
	fatalError: string | null;
}

export interface Run {
	jobId: string;
	view: RunView;
	startedAtMs: number;
	finishedAtMs: number | null;
	savedAt: string | null;
}

export interface PlaygroundSelection {
	query: string;
	strategies: ReadonlySet<StrategyName>;
	knowledgeBaseIds: string[];
	indexIds: string[];
	providers: ProviderSelections;
	unavailableStrategies: UnavailableStrategies;
}

export type BatchRequestDraft =
	| { ok: true; batch: BatchRequest }
	| { ok: false; message: string };

export type MetricKey =
	| "latency"
	| "total_tokens"
	| "prompt_tokens"
	| "completion_tokens"
	| "model_calls"
	| "passages";

export type SortDirection = "asc" | "desc";

export interface SortState {
	key: MetricKey | "order";
	direction: SortDirection;
}

export interface Metric {
	key: MetricKey;
	label: string;
	measure: (result: RAGResult) => number;
	format: (measurement: number) => string;
	markLowest: boolean;
}

export interface ScoreboardColumn {
	metric: Metric;
	maximum: number;
	lowest: number;
	highlightsLowest: boolean;
}

export type FinishedRun = StrategyRun & { result: RAGResult };

export interface RunFocus {
	strategy: StrategyName;
	indexId: string;
}

export interface PassageUsage {
	passageKey: string;
	conceptPath: string;
	label: string | null;
	indexId: string;
	ranksByRunKey: Map<string, number>;
}

export type WorkspaceView = "overview" | "pipelines" | "evaluation";

export type StageKind =
	| "retrieve"
	| "fuse"
	| "llm"
	| "graph"
	| "tool"
	| "answer";

export interface FlowNode {
	key: string;
	step: TraceStep;
	label: string;
	kind: StageKind;
	count: string;
	note: string;
	sharePercent: number;
}

export interface FlowStage {
	key: string;
	nodes: FlowNode[];
	latencyMs: number;
	sharePercent: number;
}

export interface SignalEntry {
	rank: number;
	chunk: RetrievedChunk;
}

export interface ScoreSignal {
	key: string;
	label: string;
	stageIndex: number;
	maximum: number;
	formatScore: (chunk: RetrievedChunk) => string;
	scoreOf: (chunk: RetrievedChunk) => number;
	entries: Map<string, SignalEntry>;
}

export interface SignalStage {
	key: string;
	label: string;
	signals: ScoreSignal[];
}

export interface CandidateRow {
	chunk: RetrievedChunk;
	contextRank: number | null;
	lastStageIndex: number;
	bestRankInLastStage: number;
	cutAt: string;
}
