import type { UnavailableStrategies } from '../strategies';
import type { ProviderSelections } from '../providers/schemas';
import type {
	BatchJobSnapshot,
	BatchRequest,
	StrategyRun,
	RAGResult,
	RetrievedChunk,
	StrategyName,
	TraceStep,
} from '../schemas';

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
	startedAt: number;
	finishedAt: number | null;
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

export type BatchRequestDraft = { ok: true; batch: BatchRequest } | { ok: false; message: string };

export type MetricKey =
	| 'latency'
	| 'total_tokens'
	| 'prompt_tokens'
	| 'completion_tokens'
	| 'model_calls'
	| 'passages';

export type SortDirection = 'asc' | 'desc';

export interface SortState {
	key: MetricKey | 'order';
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
	conceptPath: string;
	label: string | null;
	indexId: string;
	ranksByRunKey: Map<string, number>;
}

export type WorkspaceView = 'overview' | 'pipelines' | 'evaluation';

export type AppSection =
	| 'playground'
	| 'experiments'
	| 'chunking'
	| 'history'
	| 'settings'
	| 'providers'
	| 'infrastructure'
	| 'datasets';

export type StageKind = 'retrieve' | 'fuse' | 'llm' | 'graph' | 'tool' | 'answer';

export interface FlowNode {
	step: TraceStep;
	label: string;
	kind: StageKind;
	count: string;
	note: string;
	sharePercent: number;
}

export interface FlowStage {
	nodes: FlowNode[];
	latencyMs: number;
	sharePercent: number;
}

export interface SignalEntry {
	rank: number;
	chunk: RetrievedChunk;
}

export interface ScoreSignal {
	label: string;
	stageIndex: number;
	maximum: number;
	formatScore: (chunk: RetrievedChunk) => string;
	scoreOf: (chunk: RetrievedChunk) => number;
	entries: Map<string, SignalEntry>;
}

export interface SignalStage {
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
