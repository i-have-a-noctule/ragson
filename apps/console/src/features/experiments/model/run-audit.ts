import {
	ESTIMATED_COST_LABEL,
	formatCost,
	formatInt,
	formatPercent,
} from "@/shared/lib/format";
import type {
	AuditDropReason,
	AuditPassage,
	AuditStage,
	AuditStageKind,
} from "./experiment-types";
import { toolCallViewOf, toolNameOf } from "./tool-calls";

export const AUDIT_DROP_LABELS: Record<AuditDropReason, string> = {
	cut_by_top_k: "Cut by top_k",
	below_minimum_score: "Below the minimum score",
	judged_irrelevant: "Judged irrelevant",
	same_parent: "Same parent as a kept passage",
};

const KIND_LABELS: Record<AuditStageKind, string> = {
	query: "Query",
	facts: "Facts",
	retrieve: "Search",
	fuse: "Fuse",
	graph: "Graph",
	rerank: "Rerank",
	select: "Select",
	tool_call: "Tool call",
	prompt: "Prompt sent",
	answer: "Answer",
};

// Mirrors the query enrichment techniques; the trace step of each one is `enrich.<technique>`.
const ENRICHMENT_LABELS: Record<string, string> = {
	routing: "Routing",
	rewriting: "Rewrite",
	decomposition: "Decomposition",
	expansion: "Expansion",
	hypothetical_answer: "Hypothetical answer",
};

const SEARCH_LABELS: Record<string, string> = {
	vector: "Vector search",
	bm25: "BM25 search",
	hybrid: "Hybrid search",
	graph: "Graph search",
};

const ENRICHMENT_PREFIX = "enrich.";
const FACT_FILTER_STEP = "entity_graph.filter_facts";

// The steps of the entity graph search (ragson_sdk/strategies/run.py).
const ENTITY_GRAPH_LABELS: Record<string, string> = {
	"entity_graph.link_facts": "Fact search",
	[FACT_FILTER_STEP]: "Fact filter",
	"entity_graph.rank": "Graph rank",
};

const ENTITY_GRAPH_DESCRIPTIONS: Record<string, string> = {
	"entity_graph.link_facts":
		"Searched the facts of the entity graph that are nearest to the question.",
	[FACT_FILTER_STEP]:
		"A model read the linked facts and dropped the ones that do not help.",
	"entity_graph.rank":
		"Walked the graph from the facts and ranked the passages that the walk reached.",
};
const SEARCH_PREFIX = "retrieve.";
const STEP_SUFFIX_SEPARATOR = ":";

/** The colour family of a station: teal finds passages, silver scores them, violet is a model. */
export type StationTone = "retrieval" | "scoring" | "model" | "error";

const KIND_TONES: Record<AuditStageKind, StationTone> = {
	query: "retrieval",
	facts: "retrieval",
	retrieve: "retrieval",
	fuse: "retrieval",
	graph: "retrieval",
	rerank: "scoring",
	select: "scoring",
	tool_call: "retrieval",
	prompt: "model",
	answer: "model",
};

const isEnrichment = (stage: AuditStage) =>
	stage.kind === "query" && stage.step.startsWith(ENRICHMENT_PREFIX);

const baseStepOf = (stage: AuditStage) =>
	stage.step.split(STEP_SUFFIX_SEPARATOR)[0];

const isFactFilter = (stage: AuditStage) =>
	baseStepOf(stage) === FACT_FILTER_STEP;

export function stationTone(stage: AuditStage): StationTone {
	if (stage.tool_error) return "error";
	return isEnrichment(stage) || isFactFilter(stage)
		? "model"
		: KIND_TONES[stage.kind];
}

const capitalized = (text: string) =>
	text.charAt(0).toUpperCase() + text.slice(1).replaceAll("_", " ");

export function stageLabel(stage: AuditStage): string {
	const [base, suffix] = stage.step.split(STEP_SUFFIX_SEPARATOR);
	if (isEnrichment(stage)) {
		const technique = base.slice(ENRICHMENT_PREFIX.length);
		return ENRICHMENT_LABELS[technique] ?? capitalized(technique);
	}
	if (stage.kind === "retrieve" && base.startsWith(SEARCH_PREFIX)) {
		const retriever = base.slice(SEARCH_PREFIX.length);
		const name = SEARCH_LABELS[retriever] ?? `${capitalized(retriever)} search`;
		return suffix === undefined
			? name
			: `${name} · query ${Number(suffix) + 1}`;
	}
	const entityGraphLabel = ENTITY_GRAPH_LABELS[base];
	if (entityGraphLabel !== undefined)
		return suffix === undefined
			? entityGraphLabel
			: `${entityGraphLabel} · query ${Number(suffix) + 1}`;
	if (stage.kind === "tool_call")
		return (
			toolCallViewOf(stage)?.title ??
			`${KIND_LABELS.tool_call} · ${toolNameOf(stage)}`
		);
	return KIND_LABELS[stage.kind];
}

const ENRICHMENT_DESCRIPTIONS: Record<string, string> = {
	routing: "Chose the root folders that the search reads.",
	rewriting: "Rewrote the question for search.",
	decomposition: "Split the question into smaller questions.",
	expansion: "Added search queries next to the ones it read.",
	hypothetical_answer: "Wrote a likely answer and searches with it.",
};

const KIND_DESCRIPTIONS: Record<AuditStageKind, string> = {
	query: "Searched the question as written, with no enrichment.",
	facts: "Read facts of the entity graph.",
	retrieve:
		"Searched the index with the queries on the left and ranked what it found.",
	fuse: "Merged the parallel lists into one ranking. A passage that several lists found ranks higher.",
	graph:
		"Expanded the seed concepts through their links and ranked the passages.",
	rerank: "Scored the passages again and reordered them.",
	select:
		"Kept the passages that reach the model and dropped the rest, with the reason.",
	tool_call: "The agent called a tool and read what it returned.",
	prompt:
		"Built the prompt that the answer model read, from the passages on the left.",
	answer: "Wrote the answer. The passages on the right are the ones it cites.",
};

export function stageDescription(stage: AuditStage): string {
	if (isEnrichment(stage)) {
		const technique = stage.step.slice(ENRICHMENT_PREFIX.length);
		return ENRICHMENT_DESCRIPTIONS[technique] ?? KIND_DESCRIPTIONS.query;
	}
	return (
		ENTITY_GRAPH_DESCRIPTIONS[baseStepOf(stage)] ??
		KIND_DESCRIPTIONS[stage.kind]
	);
}

/** Stations in the order of the run; the stages of one parallel group share one row. */
export function metroRows(stages: readonly AuditStage[]): number[][] {
	const rows: number[][] = [];
	stages.forEach((stage, index) => {
		const previous = rows.at(-1);
		const group = stage.parallel_group;
		const sharesRow =
			group !== null &&
			group !== undefined &&
			previous !== undefined &&
			stages[previous[0]].parallel_group === group;
		if (sharesRow) previous.push(index);
		else rows.push([index]);
	});
	return rows;
}

export interface ClockSegment {
	key: string;
	stageIndexes: readonly number[];
	tone: StationTone;
	milliseconds: number;
}

export interface RunClock {
	segments: readonly ClockSegment[];
	totalMilliseconds: number;
	modelShare: number;
}

/** The time of the run by row: parallel stages count once, by the slowest of them. */
export function runClock(stages: readonly AuditStage[]): RunClock {
	const segments = metroRows(stages).map((row) => ({
		key: row.join("+"),
		stageIndexes: row,
		tone: stationTone(stages[row[0]]),
		milliseconds: Math.max(
			...row.map((index) => stages[index].latency_ms ?? 0),
		),
	}));
	const totalMilliseconds = segments.reduce(
		(total, segment) => total + segment.milliseconds,
		0,
	);
	const modelMilliseconds = segments
		.filter((segment) => segment.tone === "model")
		.reduce((total, segment) => total + segment.milliseconds, 0);
	return {
		segments,
		totalMilliseconds,
		modelShare:
			totalMilliseconds > 0 ? modelMilliseconds / totalMilliseconds : 0,
	};
}

export type AmountUnit =
	| "question"
	| "queries"
	| "facts"
	| "passages"
	| "prompt"
	| "citations"
	| "arguments";

const UNIT_WORDS: Record<AmountUnit, [string, string]> = {
	question: ["question", "questions"],
	queries: ["query", "queries"],
	facts: ["fact", "facts"],
	passages: ["passage", "passages"],
	prompt: ["prompt", "prompts"],
	citations: ["citation", "citations"],
	arguments: ["call", "calls"],
};

export const unitWord = (count: number, unit: AmountUnit) =>
	UNIT_WORDS[unit][count === 1 ? 0 : 1];

export const formatAmount = (count: number, unit: AmountUnit) =>
	`${formatInt(count)} ${unitWord(count, unit)}`;

export interface AuditItem {
	id: string;
	label: string;
	detail: string | null;
	passage: AuditPassage | null;
}

/** How one item moves from the input to the output of a step; the threads draw it. */
export type ThreadKind =
	"same" | "up" | "down" | "agreed" | "derived" | "found" | "dropped" | "left";

export interface Thread {
	key: string;
	itemId: string;
	from: number | null;
	to: number | null;
	toDropped: boolean;
	kind: ThreadKind;
}

export interface StageFlow {
	input: readonly AuditItem[];
	inputUnit: AmountUnit;
	output: readonly AuditItem[];
	outputUnit: AmountUnit;
	dropped: readonly AuditItem[];
	droppedLabel: string;
	droppedUnit: AmountUnit;
	threads: readonly Thread[];
}

const textItem = (
	id: string,
	text: string,
	detail: string | null,
): AuditItem => ({
	id,
	label: text,
	detail,
	passage: null,
});

const scoreText = (score: number | null | undefined) =>
	score === null || score === undefined ? null : formatPercent(score);

const passageItem = (
	passage: AuditPassage,
	detail?: string | null,
): AuditItem => ({
	id: passage.chunk_id,
	label: passage.concept_path,
	detail: detail === undefined ? scoreText(passage.score) : detail,
	passage,
});

const queryItems = (queries: readonly string[]) =>
	queries.map((query, position) => textItem(`query:${position}`, query, null));

const factItems = (facts: AuditStage["facts"]) =>
	facts.map((fact) =>
		textItem(`fact:${fact.text}`, fact.text, scoreText(fact.score)),
	);

/** The facts that the step right before this one passed on. */
const factsBefore = (stages: readonly AuditStage[], index: number) =>
	(stages[index - 1]?.facts ?? []).filter((fact) => fact.kept);

const RANKING_KINDS: ReadonlySet<AuditStageKind> = new Set([
	"retrieve",
	"fuse",
	"graph",
	"rerank",
	"select",
]);

function previousRanking(
	stages: readonly AuditStage[],
	index: number,
): AuditStage | null {
	for (let position = index - 1; position >= 0; position -= 1)
		if (
			RANKING_KINDS.has(stages[position].kind) &&
			stages[position].passages.length > 0
		)
			return stages[position];
	return null;
}

function latestQueries(
	stages: readonly AuditStage[],
	index: number,
	question: string,
): readonly string[] {
	for (let position = index - 1; position >= 0; position -= 1)
		if (
			stages[position].kind === "query" &&
			stages[position].search_queries.length > 0
		)
			return stages[position].search_queries;
	return [question];
}

const keptOf = (stage: AuditStage) =>
	stage.passages.filter((passage) => passage.kept);

/** What reached the answer model: the last ranking and what the tools returned. */
function evidenceBefore(
	stages: readonly AuditStage[],
	index: number,
): AuditPassage[] {
	const toolCalls = stages
		.slice(0, index)
		.filter((stage) => stage.kind === "tool_call");
	// A search tool returns the passages of its own rankings that the model did not have yet.
	const rankingIsInToolCalls = toolCalls.some(
		(stage) => toolNameOf(stage) === "search",
	);
	const ranking = rankingIsInToolCalls ? null : previousRanking(stages, index);
	const passages = [
		...(ranking === null ? [] : keptOf(ranking)),
		...toolCalls.flatMap((stage) => stage.passages),
	];
	return [
		...new Map(passages.map((passage) => [passage.chunk_id, passage])).values(),
	];
}

const fanThreads = (outputs: readonly AuditItem[]): Thread[] =>
	outputs.map((item, position) => ({
		key: `derived:${item.id}`,
		itemId: item.id,
		from: 0,
		to: position,
		toDropped: false,
		kind: "derived",
	}));

const foundThreads = (outputs: readonly AuditItem[]): Thread[] =>
	outputs.map((item, position) => ({
		key: `found:${item.id}`,
		itemId: item.id,
		from: null,
		to: position,
		toDropped: false,
		kind: "found",
	}));

/** Threads that follow each item by its id, from the input list to the output or the drops. */
function idThreads(
	input: readonly AuditItem[],
	output: readonly AuditItem[],
	dropped: readonly AuditItem[],
	kindOf: (item: AuditItem) => ThreadKind,
): Thread[] {
	const threads: Thread[] = input.map((item, position) => {
		const to = output.findIndex((candidate) => candidate.id === item.id);
		const droppedAt = dropped.findIndex(
			(candidate) => candidate.id === item.id,
		);
		if (to >= 0)
			return {
				key: `in:${item.id}`,
				itemId: item.id,
				from: position,
				to,
				toDropped: false,
				kind: kindOf(output[to]),
			};
		return {
			key: `in:${item.id}`,
			itemId: item.id,
			from: position,
			to: droppedAt >= 0 ? droppedAt : null,
			toDropped: droppedAt >= 0,
			kind: droppedAt >= 0 ? "dropped" : "left",
		};
	});
	output.forEach((item, position) => {
		if (!input.some((candidate) => candidate.id === item.id))
			threads.push({
				key: `out:${item.id}`,
				itemId: item.id,
				from: null,
				to: position,
				toDropped: false,
				kind: "found",
			});
	});
	return threads;
}

function rankMoveOf(item: AuditItem): ThreadKind {
	const passage = item.passage;
	if (
		passage === null ||
		passage.previous_rank === null ||
		passage.previous_rank === undefined
	)
		return "same";
	if (passage.rank < passage.previous_rank) return "up";
	if (passage.rank > passage.previous_rank) return "down";
	return "same";
}

function rankingOutcome(stage: AuditStage): {
	output: AuditItem[];
	dropped: AuditItem[];
} {
	const output = keptOf(stage).map((passage) => passageItem(passage));
	const dropped = [
		...stage.dropped.map((drop) => ({
			id: drop.chunk_id,
			label: drop.concept_path,
			detail: drop.detail || AUDIT_DROP_LABELS[drop.reason],
			passage: null,
		})),
		...stage.passages
			.filter((passage) => !passage.kept)
			.filter(
				(passage) =>
					!stage.dropped.some((drop) => drop.chunk_id === passage.chunk_id),
			)
			.map((passage) => passageItem(passage, "Below the cut")),
	];
	return { output, dropped };
}

/** The input lists of a fusion: the stages of the parallel group right before it. */
function fusionInputs(
	stages: readonly AuditStage[],
	index: number,
): AuditStage[] {
	const before = stages[index - 1];
	if (before?.parallel_group === null || before?.parallel_group === undefined)
		return [];
	return stages
		.slice(0, index)
		.filter((stage) => stage.parallel_group === before.parallel_group);
}

/** The input, the output, the drops and the threads of one stage of the run. */
export function stageFlow(
	stages: readonly AuditStage[],
	index: number,
	question: string,
): StageFlow {
	const stage = stages[index];
	const noDrops = {
		dropped: [],
		droppedLabel: "Dropped",
		droppedUnit: "passages",
	} as const;

	if (stage.kind === "query") {
		const input =
			stage.input_queries.length > 0
				? queryItems(stage.input_queries)
				: [textItem("question", question, null)];
		const output = [
			...queryItems(stage.search_queries),
			...stage.root_folders.map((folder) =>
				textItem(`folder:${folder}`, folder, "folder"),
			),
		];
		const threads: Thread[] = output.map((item, position) => {
			const same = input.findIndex(
				(candidate) => candidate.label === item.label,
			);
			return {
				key: `query:${item.id}`,
				itemId: item.id,
				from: same >= 0 ? same : input.length === 1 ? 0 : null,
				to: position,
				toDropped: false,
				kind: same >= 0 ? "same" : input.length === 1 ? "derived" : "found",
			};
		});
		return {
			input,
			inputUnit: stage.input_queries.length > 0 ? "queries" : "question",
			output,
			outputUnit: "queries",
			...noDrops,
			threads,
		};
	}

	if (stage.kind === "facts") {
		const output = factItems(stage.facts.filter((fact) => fact.kept));
		if (!isFactFilter(stage)) {
			const input = queryItems(latestQueries(stages, index, question));
			return {
				input,
				inputUnit: "queries",
				output,
				outputUnit: "facts",
				...noDrops,
				threads: input.length === 1 ? fanThreads(output) : foundThreads(output),
			};
		}
		const input = factItems(stage.facts);
		const dropped = factItems(stage.facts.filter((fact) => !fact.kept));
		return {
			input,
			inputUnit: "facts",
			output,
			outputUnit: "facts",
			dropped,
			droppedLabel: "Do not help",
			droppedUnit: "facts",
			threads: idThreads(input, output, dropped, () => "same"),
		};
	}

	const startingFacts = factsBefore(stages, index);
	if (stage.kind === "graph" && startingFacts.length > 0) {
		const { output, dropped } = rankingOutcome(stage);
		return {
			input: factItems(startingFacts),
			inputUnit: "facts",
			output,
			outputUnit: "passages",
			dropped,
			droppedLabel: "Below the cut",
			droppedUnit: "passages",
			threads:
				startingFacts.length === 1 ? fanThreads(output) : foundThreads(output),
		};
	}

	if (
		stage.kind === "tool_call" ||
		(stage.kind === "retrieve" && stage.parallel_group != null)
	) {
		const input =
			stage.kind === "tool_call"
				? [
						textItem(
							"arguments",
							JSON.stringify(stage.tool_arguments ?? {}),
							"arguments",
						),
					]
				: queryItems(
						stage.search_queries.length > 0
							? stage.search_queries
							: latestQueries(stages, index, question),
					);
		const output = stage.passages.map((passage) => passageItem(passage));
		return {
			input,
			inputUnit: stage.kind === "tool_call" ? "arguments" : "queries",
			output,
			outputUnit: "passages",
			...noDrops,
			threads: input.length === 1 ? fanThreads(output) : foundThreads(output),
		};
	}

	if (
		stage.kind === "retrieve" ||
		(stage.kind === "graph" && previousRanking(stages, index) === null)
	) {
		const input = queryItems(
			stage.search_queries.length > 0
				? stage.search_queries
				: latestQueries(stages, index, question),
		);
		const { output, dropped } = rankingOutcome(stage);
		const fanned =
			input.length === 1 ? fanThreads(output) : foundThreads(output);
		return {
			input,
			inputUnit: "queries",
			output,
			outputUnit: "passages",
			dropped,
			droppedLabel: "Below the cut",
			droppedUnit: "passages",
			threads: fanned,
		};
	}

	if (stage.kind === "fuse") {
		const lists = fusionInputs(stages, index);
		const labels = new Map(lists.map((list) => [list.step, stageLabel(list)]));
		const firstSeen = new Map<string, AuditPassage>();
		for (const list of lists)
			for (const passage of list.passages)
				if (!firstSeen.has(passage.chunk_id))
					firstSeen.set(passage.chunk_id, passage);
		const fused = new Map(
			stage.passages.map((passage) => [passage.chunk_id, passage]),
		);
		const input = [...firstSeen.values()].map((passage) => {
			const ranks = fused.get(passage.chunk_id)?.input_ranks ?? [];
			return passageItem(
				passage,
				ranks
					.map((rank) => `${labels.get(rank.step) ?? rank.step} ${rank.rank}`)
					.join(" · ") || null,
			);
		});
		const { output, dropped } = rankingOutcome(stage);
		const agreed = (item: AuditItem): ThreadKind =>
			(item.passage?.input_ranks.length ?? 0) > 1 ? "agreed" : "same";
		return {
			input,
			inputUnit: "passages",
			output,
			outputUnit: "passages",
			dropped,
			droppedLabel: "Below the cut",
			droppedUnit: "passages",
			threads: idThreads(input, output, dropped, agreed),
		};
	}

	if (RANKING_KINDS.has(stage.kind)) {
		const before = previousRanking(stages, index);
		const input = (before === null ? stage.passages : keptOf(before)).map(
			(passage) => passageItem(passage),
		);
		const { output, dropped } = rankingOutcome(stage);
		return {
			input,
			inputUnit: "passages",
			output,
			outputUnit: "passages",
			dropped,
			droppedLabel: "Dropped",
			droppedUnit: "passages",
			threads: idThreads(input, output, dropped, rankMoveOf),
		};
	}

	const evidence = evidenceBefore(stages, index).map((passage) =>
		passageItem(passage),
	);

	if (stage.kind === "prompt") {
		const prompt = textItem(
			"prompt",
			stage.prompt?.prompt_name ?? stage.step,
			stage.prompt?.prompt_version ?? null,
		);
		return {
			input: evidence,
			inputUnit: "passages",
			output: [prompt],
			outputUnit: "prompt",
			...noDrops,
			threads: evidence.map((item, position) => ({
				key: `prompt:${item.id}`,
				itemId: item.id,
				from: position,
				to: 0,
				toDropped: false,
				kind: "same",
			})),
		};
	}

	const cited = new Set(stage.cited_chunk_ids);
	const output = evidence.filter((item) => cited.has(item.id));
	const dropped = evidence
		.filter((item) => !cited.has(item.id))
		.map((item) => ({ ...item, detail: "Not cited" }));
	return {
		input: evidence,
		inputUnit: "passages",
		output,
		outputUnit: "citations",
		dropped,
		droppedLabel: "Not cited",
		droppedUnit: "passages",
		threads: idThreads(evidence, output, dropped, () => "agreed"),
	};
}

export interface UsageFacts {
	model: string | null;
	tokens: string | null;
	cost: string | null;
}

const estimatedLabel = (costUsd: number, isEstimated: boolean) =>
	isEstimated
		? `${formatCost(costUsd, true)} ${ESTIMATED_COST_LABEL}`
		: formatCost(costUsd);

export function usageFacts(stage: AuditStage): UsageFacts {
	const usage = stage.usage;
	const hasTokens =
		usage !== null &&
		usage !== undefined &&
		(usage.prompt_tokens > 0 || usage.completion_tokens > 0);
	return {
		model: stage.model ?? null,
		tokens: hasTokens
			? `${formatInt(usage.prompt_tokens)} in · ${formatInt(usage.completion_tokens)} out tokens`
			: null,
		cost:
			usage?.cost_usd === null || usage?.cost_usd === undefined
				? null
				: estimatedLabel(usage.cost_usd, usage.cost_is_estimated),
	};
}
