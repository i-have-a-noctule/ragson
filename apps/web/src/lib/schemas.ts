// Wire contract of rag-backend (packages/rag-sdk/src/rag_sdk/strategies/schemas.py,
// packages/rag-sdk/src/rag_sdk/chunks/schemas.py, apps/server/src/rag_server/application/jobs/schemas.py): keep in sync.

import type { ProviderProvenance, ProviderSelection, ProviderSelections } from './providers/schemas';

export type StrategyName =
	| 'simple'
	| 'hybrid_bm25'
	| 'hybrid_bm25_rerank'
	| 'evidence_judge'
	| 'knowledge_graph'
	| 'multi_query'
	| 'agentic';

export type LatencyComponent =
	| 'query_embedding'
	| 'vector_search'
	| 'document_fetch'
	| 'lexical_scoring'
	| 'graph_traversal'
	| 'candidate_ranking'
	| 'query_rewriting'
	| 'reranking'
	| 'agent_reasoning'
	| 'answer_generation';

export type TrustTier = 'unverified' | 'machine-confirmed' | 'human-reviewed';
export type EvidenceVerdict = 'relevant' | 'irrelevant' | 'unjudged';
export type AgentToolName = 'search' | 'read_concept' | 'follow_links';

export interface ConceptAttributes {
	title: string | null;
	concept_type: string | null;
	status: string;
	trust_tier: TrustTier;
	tags: string[];
	source_ids: string[];
	stale_after: string | null;
	is_stale: boolean;
}

export interface ChunkSignals {
	retrieval_score: number | null;
	graph_hops: number | null;
	evidence_verdict: EvidenceVerdict | null;
	evidence_reason: string | null;
	ranking_fallback: boolean;
	found_by: AgentToolName | null;
}

// Every score is in [0, 1], higher is better.
export interface RetrievedChunk {
	chunk_id: string;
	knowledge_base_id: string;
	concept_path: string;
	ordinal: number;
	heading_path: string | null;
	text: string;
	content_hash: string;
	concept: ConceptAttributes;
	score: number;
	signals: ChunkSignals;
}

export interface TraceStep {
	step: string;
	detail: Record<string, unknown>;
	latency_ms: number;
}

export interface TokenUsage {
	prompt_tokens: number;
	completion_tokens: number;
	model_calls: number;
	cost_usd?: number | null;
}

export interface RAGResult {
	strategy: StrategyName;
	query: string;
	knowledge_base_ids: string[];
	index_id: string;
	answer: string;
	chunks: RetrievedChunk[];
	trace: TraceStep[];
	token_usage: TokenUsage;
	latency_ms: number;
	latency_breakdown: Partial<Record<LatencyComponent, number>>;
	model: string;
	providers_used?: ProviderProvenance[];
	created_at: string;
	trace_id: string | null;
}

export type GateName = 'unsupported_figures' | 'hallucination_detector' | 'retrieval_answer_mismatch';

export type GateStatus = 'passed' | 'failed' | 'not_evaluated';

export type ReferenceFreeMetric =
	| 'unsupported_figure_count'
	| 'hallucinated_character_fraction'
	| 'sentence_support'
	| 'citations_outside_context_count'
	| 'question_context_similarity'
	| 'over_refusal'
	| 'cross_strategy_agreement'
	| 'tool_call_count'
	| 'duplicate_search_count'
	| 'evidence_path_score';

export interface GateResult {
	name: GateName;
	status: GateStatus;
	detail: string;
}

export interface FlaggedSpan {
	text: string;
	start: number;
	end: number;
	confidence: number;
}

export interface AnswerEvaluation {
	passed: boolean;
	gates: GateResult[];
	unsupported_figures: string[];
	flagged_spans: FlaggedSpan[];
	reference_free_metrics: Partial<Record<ReferenceFreeMetric, number | null>>;
	reference_metrics: Record<string, number | null>;
	evaluation_errors: string[];
	metric_errors: Record<string, string>;
}

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

export type RunStatus = 'pending' | 'running' | 'done' | 'failed';

export interface ExperimentRun {
	strategy: StrategyName;
	index_id: string;
	status: RunStatus;
	result: RAGResult | null;
	error: string | null;
	// Absent when the backend predates answer evaluation.
	evaluation?: AnswerEvaluation | null;
	evaluation_error?: string | null;
}

export interface BatchJobSnapshot {
	job_id: string;
	status: JobStatus;
	strategies: StrategyName[];
	index_ids: string[];
	runs: ExperimentRun[];
	embedding_warm_up_ms: number | null;
	providers_used?: ProviderProvenance[];
	created_at: string;
	started_at: string | null;
	finished_at: string | null;
}

export interface MetricSummary {
	mean: number;
	confidence_interval_low: number;
	confidence_interval_high: number;
	sample_count: number;
}

export interface StrategyScorecard {
	strategy: StrategyName;
	index_id: string;
	metrics: Record<string, MetricSummary>;
	difference_from_baseline: Record<string, MetricSummary>;
}

export interface EvaluationCase {
	case_id: string;
	question: string;
	expected_answer: string;
	expected_source_paths: string[];
}

export interface EvaluationJob {
	job_id: string;
	dataset_id: string;
	knowledge_base_ids: string[];
	strategies: StrategyName[];
	index_ids: string[];
	baseline_strategy: StrategyName;
	correctness_judge_configured: boolean;
	cases: { case: EvaluationCase; runs: ExperimentRun[] }[];
	status: JobStatus;
	providers_used?: ProviderProvenance[];
	scorecards: StrategyScorecard[];
	created_at: string;
	finished_at: string | null;
}

export type ExecutionKind = 'batch' | 'evaluation' | 'single';

export interface ExecutionSummary {
	execution_id: string;
	kind: ExecutionKind;
	status: string;
	question: string;
	knowledge_base_ids: string[];
	strategies: StrategyName[];
	index_ids: string[];
	run_count: number;
	scored_count: number;
	passed_count: number;
	created_at: string;
	finished_at: string | null;
}

export interface SingleExecution {
	result: RAGResult;
	evaluation: AnswerEvaluation | null;
}

export interface ExecutionRecord {
	summary: ExecutionSummary;
	batch: BatchJobSnapshot | null;
	evaluation: EvaluationJob | null;
	single: SingleExecution | null;
}

export interface BatchSubmission {
	job_id: string;
	status: JobStatus;
	total: number;
	status_url: string;
}

export type ParameterValue = number | boolean;

export type StrategyParameterOverrides = Partial<
	Record<StrategyName, Record<string, ParameterValue>>
>;

export interface BatchRequest {
	query: string;
	knowledge_base_ids: string[];
	strategies: StrategyName[];
	index_ids: string[];
	providers?: ProviderSelections;
	parameters: StrategyParameterOverrides;
}

export interface ParameterSource {
	label: string;
	url: string;
}

export interface ParameterSpec {
	name: string;
	title: string;
	description: string;
	type: 'integer' | 'number' | 'boolean';
	default: ParameterValue;
	minimum: number | null;
	maximum: number | null;
	exclusive_minimum: number | null;
	at_least_parameter: string | null;
	recommended_range: string;
	sources: ParameterSource[];
}

export interface StrategyParameterCatalog {
	strategy: StrategyName;
	parameters: ParameterSpec[];
	available: boolean;
	unavailable_reason: string | null;
}

export interface KnowledgeBaseInfo {
	id: string;
	ingested: boolean;
	chunks: number;
	last_ingested_at: string | null;
	embedding_model: string | null;
}

export interface HealthStatus {
	status: 'ok' | 'degraded';
	vector_store: boolean;
	database: boolean;
	graph_store: boolean | null;
}

export interface StrategyInfo {
	id: StrategyName;
	label: string;
	shortLabel: string;
	pipeline: string;
	description: string;
}

export type ChunkerName =
	| 'whole_doc'
	| 'fixed_size'
	| 'recursive'
	| 'sentence'
	| 'markdown_headings'
	| 'semantic';

export type ChunkingConfig =
	| { chunker: 'whole_doc' }
	| { chunker: 'fixed_size'; chunk_size: number; chunk_overlap: number }
	| { chunker: 'recursive'; chunk_size: number; chunk_overlap: number }
	| { chunker: 'sentence'; sentences_per_chunk: number; sentence_overlap: number }
	| { chunker: 'markdown_headings'; min_section_characters: number }
	| {
			chunker: 'semantic';
			breakpoint_percentile: number;
			sentence_buffer_size: number;
			max_chunk_characters: number;
	  };

export type IndexStatus = 'building' | 'ready' | 'failed';

export interface IndexInfo {
	knowledge_base_id: string;
	index_id: string;
	is_default: boolean;
	status: IndexStatus;
	chunker: string | null;
	chunking: ChunkingConfig | null;
	chunks: number;
	average_chunk_characters: number | null;
	embedding_model: string | null;
	last_ingested_at: string | null;
	error: string | null;
}

export interface IndexBuildRequest {
	chunking: ChunkingConfig;
	replace_default: boolean;
	embedding?: ProviderSelection | null;
}

export interface IndexBuildSubmission {
	knowledge_base_id: string;
	index_id: string;
	status: IndexStatus;
}

export interface ChunkPreview {
	ordinal: number;
	heading_path: string | null;
	text: string;
	characters: number;
}

export interface ChunkSizeBucket {
	lower_bound_characters: number;
	upper_bound_characters: number | null;
	chunks: number;
}

export interface ChunkSizeSummary {
	documents: number;
	chunks: number;
	average_characters: number;
	smallest_characters: number;
	largest_characters: number;
	size_buckets: ChunkSizeBucket[];
}

export interface DocumentChunkingPreview {
	concept_path: string;
	title: string;
	characters: number;
	chunks: ChunkPreview[];
}

export interface ChunkingPreview {
	knowledge_base_id: string;
	chunking: ChunkingConfig;
	page: number;
	page_count: number;
	documents_per_page: number;
	total_documents: number;
	documents: DocumentChunkingPreview[];
	knowledge_base_summary: ChunkSizeSummary | null;
}
