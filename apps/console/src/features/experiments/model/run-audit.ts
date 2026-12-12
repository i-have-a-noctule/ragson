import { formatPercent } from "@/shared/lib/format";
import type {
	AuditDropReason,
	AuditStage,
	AuditStageKind,
	SentPrompt,
} from "./experiment-types";
import { formatStageTime } from "./stage-latency";

export const AUDIT_STAGE_LABELS: Record<AuditStageKind, string> = {
	query: "Query",
	retrieve: "Retrieve",
	fuse: "Fuse",
	graph: "Graph",
	rerank: "Rerank",
	select: "Select",
	tool_call: "Tool call",
	prompt: "Prompt sent",
	answer: "Answer",
};

export const AUDIT_DROP_LABELS: Record<AuditDropReason, string> = {
	cut_by_top_k: "Cut by top_k",
	below_minimum_score: "Below the minimum score",
	judged_irrelevant: "Judged irrelevant",
	same_parent: "Same parent as a kept passage",
};

/** The pipeline diagram kind of each audit stage, for the shared flow styles. */
export const AUDIT_FLOW_KINDS: Record<
	AuditStageKind,
	"retrieval" | "fusion" | "scoring" | "model"
> = {
	query: "retrieval",
	retrieve: "retrieval",
	fuse: "fusion",
	graph: "retrieval",
	rerank: "scoring",
	select: "scoring",
	tool_call: "retrieval",
	prompt: "model",
	answer: "model",
};

export interface AuditPassageRow {
	chunkId: string;
	rank: number;
	sourcePath: string;
	score: string | null;
	previousRank: number | null;
	kept: boolean;
	text: string;
}

export interface AuditDropRow {
	chunkId: string;
	sourcePath: string;
	reason: string;
	score: string | null;
	detail: string | null;
}

export interface AuditStageView {
	key: string;
	kind: AuditStageKind;
	label: string;
	step: string;
	latency: string | null;
	searchQueries: readonly string[];
	rootFolders: readonly string[];
	rows: readonly AuditPassageRow[];
	drops: readonly AuditDropRow[];
	prompt: SentPrompt | null;
	toolArguments: string | null;
	answer: string | null;
	note: string | null;
}

const scoreText = (score: number | null | undefined) =>
	score === null || score === undefined ? null : formatPercent(score);

const stageLabel = (stage: AuditStage) =>
	stage.kind === "tool_call"
		? `${AUDIT_STAGE_LABELS.tool_call} · ${stage.step.split(":").at(-1)}`
		: AUDIT_STAGE_LABELS[stage.kind];

export function auditStageViews(
	stages: readonly AuditStage[],
): AuditStageView[] {
	return stages.map((stage, position) => ({
		key: `${position}:${stage.step}`,
		kind: stage.kind,
		label: stageLabel(stage),
		step: stage.step,
		latency:
			stage.latency_ms === null || stage.latency_ms === undefined
				? null
				: formatStageTime(stage.latency_ms),
		searchQueries: stage.search_queries,
		rootFolders: stage.root_folders,
		rows: stage.passages.map((passage) => ({
			chunkId: passage.chunk_id,
			rank: passage.rank,
			sourcePath: passage.concept_path,
			score: scoreText(passage.score),
			previousRank: passage.previous_rank ?? null,
			kept: passage.kept,
			text: passage.text,
		})),
		drops: stage.dropped.map((drop) => ({
			chunkId: drop.chunk_id,
			sourcePath: drop.concept_path,
			reason: AUDIT_DROP_LABELS[drop.reason],
			score: scoreText(drop.score),
			detail: drop.detail ?? null,
		})),
		prompt: stage.prompt ?? null,
		toolArguments: stage.tool_arguments
			? JSON.stringify(stage.tool_arguments)
			: null,
		answer: stage.answer ?? null,
		note: stage.note ?? null,
	}));
}

/** Where a passage moved since the stage before: up, down, the same, or new here. */
export function rankMove(row: AuditPassageRow): "up" | "down" | "same" | "new" {
	if (row.previousRank === null) return "new";
	if (row.rank < row.previousRank) return "up";
	if (row.rank > row.previousRank) return "down";
	return "same";
}

const RANKING_KINDS: ReadonlySet<AuditStageKind> = new Set([
	"retrieve",
	"fuse",
	"graph",
	"rerank",
	"select",
]);

/** The last stage that ranks passages decides what the answer model reads. */
export function decidingStageKey(
	views: readonly AuditStageView[],
): string | null {
	const rankingViews = views.filter(
		(view) => RANKING_KINDS.has(view.kind) && view.rows.length > 0,
	);
	return rankingViews.at(-1)?.key ?? null;
}
