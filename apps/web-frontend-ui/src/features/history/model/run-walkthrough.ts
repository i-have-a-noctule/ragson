import { formatInt, formatMs, formatScore } from "@/shared/lib/format";
import { MAX_ANSWER_PASSAGE_CHARS } from "./answer-prompt";
import { CITATION_PATTERN } from "./answer-text";
import type {
	LatencyComponent,
	RAGResult,
	RetrievedChunk,
	TraceStep,
} from "./run-types";
import { detailChunks, detailRecord } from "./trace-details";
import {
	AGENT_DONE_STEP,
	AGENT_TOOL_STEP,
	BM25_RETRIEVAL_STEP,
	EVIDENCE_JUDGE_STEP,
	GRAPH_EXPAND_STEP,
	GRAPH_RANK_STEP,
	GRAPH_SEED_STEP,
	LLM_RERANK_STEP,
	QUERY_VARIANTS_STEP,
	RANK_FUSION_STEP,
	VECTOR_RETRIEVAL_STEP,
} from "./trace-steps";

export type WalkthroughKind =
	| "question"
	| "variants"
	| "search"
	| "fusion"
	| "rerank"
	| "judge"
	| "graph"
	| "tool"
	| "context"
	| "answer";

export type EntryOutcome = "kept" | "cut" | "neutral";

export type TagTone = "relevant" | "irrelevant" | "neutral";

export interface PassageInfo {
	id: string;
	conceptPath: string;
	label: string;
	text: string;
}

export interface EntryTag {
	label: string;
	tone: TagTone;
}

export interface RankedEntry {
	passageId: string;
	rank: number;
	scoreLabel: string;
	barPercent: number;
	previousRank: number | null;
	outcome: EntryOutcome;
	tags: EntryTag[];
}

export interface RankedList {
	title: string;
	note: string;
	entries: RankedEntry[];
	hiddenCount: number;
}

export interface GraphConcept {
	conceptPath: string;
	hops: number;
	passageId: string;
	isSelected: boolean;
}

export interface ToolCallView {
	name: string;
	argumentsText: string;
	resultLines: string[];
	passageIds: string[];
}

export interface WalkthroughStage {
	id: string;
	kind: WalkthroughKind;
	nodeLabel: string;
	caption: string;
	detail: string;
	durationMs: number | null;
	usesLlm: boolean;
	lists: RankedList[];
	question?: { text: string; variants: string[] };
	graph?: {
		concepts: GraphConcept[];
		nodes: number;
		edges: number;
		maxHops: number;
	};
	toolCall?: ToolCallView;
	answer?: { text: string; citedPaths: string[] };
}

export interface Walkthrough {
	stages: WalkthroughStage[];
	passages: Map<string, PassageInfo>;
}

interface ScoreFormat {
	decimalPlaces: number;
	scale: number;
	suffix: string;
}

interface ListOptions {
	format: ScoreFormat;
	previousRanks?: Map<string, number>;
	keptIds?: Set<string>;
	tagsFor?: (chunk: RetrievedChunk) => EntryTag[];
	measure?: (chunk: RetrievedChunk) => { value: number; label: string };
	limit: number;
}

const PERCENT = 100;
const LIST_LIMIT = 12;
const POOL_LIMIT = 20;
const VARIANT_LIST_LIMIT = 6;
const GRAPH_RANK_LIMIT = 12;
const TOOL_PREVIEW_CHARS = 280;
const SEARCH_RESULT_SEPARATOR = " | ";
const CHUNK_ID_SEPARATOR = "::";
const CONCEPT_FILE_EXTENSION = ".md";
const WHOLE_DOCUMENT_SUFFIX = "::doc";
// Mirrors DOCUMENT_CHUNK_ID_SUFFIX in rag_sdk/strategies/agent_tools/read_document.py.
const SOURCE_DOCUMENT_SUFFIX = "::document";
const TOOL_ARGUMENT_KEYS = [
	"query",
	"concept_path",
	"file_name",
	"sql",
] as const;
const VECTOR_SIMILARITY: ScoreFormat = {
	decimalPlaces: 3,
	scale: 1,
	suffix: "",
};
const RECIPROCAL_RANK: ScoreFormat = { decimalPlaces: 4, scale: 1, suffix: "" };
const LLM_SCORE: ScoreFormat = { decimalPlaces: 1, scale: 10, suffix: "/10" };
const IRRELEVANT_VERDICT = "irrelevant";

const stepsNamed = (result: RAGResult, name: string) =>
	result.trace.filter(
		(step) => step.step === name || step.step.startsWith(`${name}:`),
	);

const firstStep = (result: RAGResult, name: string): TraceStep | undefined =>
	stepsNamed(result, name)[0];

const detailChunkList = (
	step: TraceStep | undefined,
	key: string,
): RetrievedChunk[] => detailChunks(step, key) ?? [];

function detailNumber(
	step: TraceStep | undefined,
	key: string,
): number | undefined {
	const detailValue = step?.detail?.[key];
	return typeof detailValue === "number" ? detailValue : undefined;
}

const breakdownMs = (result: RAGResult, component: LatencyComponent) =>
	result.latency_breakdown?.[component] ?? null;

const timeText = (milliseconds: number | null | undefined) =>
	milliseconds === null || milliseconds === undefined
		? ""
		: ` It took ${formatMs(milliseconds)}.`;

const plural = (count: number, noun: string) =>
	`${formatInt(count)} ${noun}${count === 1 ? "" : "s"}`;

function passageLabel(chunk: RetrievedChunk): string {
	return chunk.heading_path || chunk.concept.title || chunk.concept_path;
}

function registerPassages(
	passages: Map<string, PassageInfo>,
	chunks: RetrievedChunk[],
): void {
	for (const chunk of chunks) {
		if (passages.has(chunk.chunk_id)) continue;
		passages.set(chunk.chunk_id, {
			id: chunk.chunk_id,
			conceptPath: chunk.concept_path,
			label: passageLabel(chunk),
			text: chunk.text,
		});
	}
}

function rankedList(
	title: string,
	note: string,
	chunks: RetrievedChunk[],
	options: ListOptions,
): RankedList {
	const measure =
		options.measure ??
		((chunk: RetrievedChunk) => ({
			value: chunk.score,
			label: `${formatScore(chunk.score * options.format.scale, options.format.decimalPlaces)}${options.format.suffix}`,
		}));
	const measuredValues = chunks.map((chunk) => measure(chunk).value);
	const lowestValue = Math.min(...measuredValues);
	const valueRange = Math.max(...measuredValues) - lowestValue;
	const entries = chunks
		.slice(0, options.limit)
		.map((chunk, index): RankedEntry => {
			const measured = measure(chunk);
			const outcome: EntryOutcome = options.keptIds
				? options.keptIds.has(chunk.chunk_id)
					? "kept"
					: "cut"
				: "neutral";
			return {
				passageId: chunk.chunk_id,
				rank: index + 1,
				scoreLabel: measured.label,
				barPercent:
					valueRange > 0
						? ((measured.value - lowestValue) / valueRange) * PERCENT
						: PERCENT,
				previousRank: options.previousRanks?.get(chunk.chunk_id) ?? null,
				outcome,
				tags: options.tagsFor?.(chunk) ?? [],
			};
		});
	return {
		title,
		note,
		entries,
		hiddenCount: Math.max(0, chunks.length - options.limit),
	};
}

const ranksOf = (chunks: RetrievedChunk[]) =>
	new Map(chunks.map((chunk, index) => [chunk.chunk_id, index + 1]));

const idsOf = (chunks: RetrievedChunk[]) =>
	new Set(chunks.map((chunk) => chunk.chunk_id));

function questionStage(
	result: RAGResult,
	usesEmbedding: boolean,
): WalkthroughStage {
	const embedsOneQuery = usesEmbedding && result.strategy !== "multi_query";
	const embeddingMs = embedsOneQuery
		? breakdownMs(result, "query_embedding")
		: null;
	return {
		id: "question",
		kind: "question",
		nodeLabel: "Question",
		caption: usesEmbedding
			? "The question becomes a vector"
			: "The agent reads the question",
		detail: usesEmbedding
			? `The embedding model turns the question into a list of numbers that captures its meaning, so it can be compared with every stored chunk.${timeText(embeddingMs)}`
			: "Nothing is retrieved yet. The model decides on its own which tool to call first.",
		durationMs: usesEmbedding ? embeddingMs : null,
		usesLlm: false,
		lists: [],
		question: { text: result.query, variants: [] },
	};
}

const promptCharacters = (chunk: RetrievedChunk, truncates: boolean) => {
	const characters = Array.from(chunk.text).length;
	const sentCharacters = truncates
		? Math.min(characters, MAX_ANSWER_PASSAGE_CHARS)
		: characters;
	return { value: sentCharacters, label: `${formatInt(sentCharacters)} chars` };
};

function contextStage(result: RAGResult, isAgentic: boolean): WalkthroughStage {
	const truncationNote = isAgentic
		? ""
		: ` Each passage is cut at ${formatInt(MAX_ANSWER_PASSAGE_CHARS)} characters.`;
	return {
		id: "context",
		kind: "context",
		nodeLabel: "Context",
		caption: isAgentic
			? `The agent collected ${plural(result.chunks.length, "passage")}`
			: `${plural(result.chunks.length, "passage")} go into the prompt`,
		detail: isAgentic
			? "Everything its tools returned is already in its conversation. These are the passages it touched, in the order it found them. Bars show their length."
			: `These are the only passages the answering model sees, numbered in this order. Bars show how much text each one adds.${truncationNote}`,
		durationMs: null,
		usesLlm: false,
		lists: [
			rankedList(
				isAgentic ? "Order found" : "Prompt order",
				isAgentic ? "characters" : "characters sent to the model",
				result.chunks,
				{
					format: VECTOR_SIMILARITY,
					keptIds: idsOf(result.chunks),
					measure: (chunk) => promptCharacters(chunk, !isAgentic),
					limit: result.chunks.length,
				},
			),
		],
	};
}

function citedPaths(answer: string): string[] {
	return [
		...new Set(
			[...answer.matchAll(CITATION_PATTERN)].map((citation) => citation[1]),
		),
	];
}

function answerStage(result: RAGResult, isAgentic: boolean): WalkthroughStage {
	const cited = citedPaths(result.answer);
	const writer = isAgentic
		? "The agent's last turn answers from its conversation"
		: "One LLM call reads the prompt and answers";
	return {
		id: "answer",
		kind: "answer",
		nodeLabel: "Answer",
		caption: "The model writes the answer",
		detail: `${writer}, citing ${plural(cited.length, "source")}.${timeText(breakdownMs(result, "answer_generation"))}`,
		durationMs: breakdownMs(result, "answer_generation"),
		usesLlm: true,
		lists: [],
		answer: { text: result.answer, citedPaths: cited },
	};
}

function hybridSearchStage(result: RAGResult): WalkthroughStage {
	const vectorStep = firstStep(result, VECTOR_RETRIEVAL_STEP);
	const bm25Step = firstStep(result, BM25_RETRIEVAL_STEP);
	const vectorChunks = detailChunkList(vectorStep, "chunks");
	const bm25Chunks = detailChunkList(bm25Step, "chunks");
	const sharedIds = new Set(
		[...idsOf(vectorChunks)].filter((id) => idsOf(bm25Chunks).has(id)),
	);
	const sharedTag = (chunk: RetrievedChunk): EntryTag[] =>
		sharedIds.has(chunk.chunk_id)
			? [{ label: "in both", tone: "relevant" }]
			: [];
	return {
		id: "search",
		kind: "search",
		nodeLabel: "Two searches",
		caption: "Meaning search and keyword search run side by side",
		detail: `Vector search ranks by closeness in meaning; BM25 ranks by shared words. They agree on ${plural(sharedIds.size, "passage")}, which fusion will reward.`,
		durationMs: (vectorStep?.latency_ms ?? 0) + (bm25Step?.latency_ms ?? 0),
		usesLlm: false,
		lists: [
			rankedList(
				"Vector",
				`similarity to the question, ${formatMs(vectorStep?.latency_ms ?? 0)}`,
				vectorChunks,
				{
					format: VECTOR_SIMILARITY,
					tagsFor: sharedTag,
					limit: LIST_LIMIT,
				},
			),
			rankedList(
				"BM25",
				`keyword rank score, ${formatMs(bm25Step?.latency_ms ?? 0)}`,
				bm25Chunks,
				{
					format: RECIPROCAL_RANK,
					tagsFor: sharedTag,
					limit: LIST_LIMIT,
				},
			),
		],
	};
}

function fusionSources(lists: { title: string; chunks: RetrievedChunk[] }[]) {
	return (chunk: RetrievedChunk): EntryTag[] =>
		lists.flatMap((list) => {
			const position = list.chunks.findIndex(
				(listed) => listed.chunk_id === chunk.chunk_id,
			);
			return position === -1
				? []
				: [
						{
							label: `${list.title} #${position + 1}`,
							tone: "neutral" as const,
						},
					];
		});
}

function hybridFusionStage(
	result: RAGResult,
	continuesToLlm: boolean,
): WalkthroughStage {
	const fusionStep = firstStep(result, RANK_FUSION_STEP);
	const fused = detailChunkList(fusionStep, "chunks");
	const vectorChunks = detailChunkList(
		firstStep(result, VECTOR_RETRIEVAL_STEP),
		"chunks",
	);
	const bm25Chunks = detailChunkList(
		firstStep(result, BM25_RETRIEVAL_STEP),
		"chunks",
	);
	const distinctCount = new Set([...idsOf(vectorChunks), ...idsOf(bm25Chunks)])
		.size;
	const smoothing = detailNumber(fusionStep, "smoothing_constant");
	const nextStep = continuesToLlm ? "go on to the LLM" : "become the context";
	return {
		id: "fusion",
		kind: "fusion",
		nodeLabel: "Fusion",
		caption: `Rank fusion merges ${plural(distinctCount, "distinct passage")}`,
		detail: `Each list adds 1 / (${smoothing ?? "k"} + rank) to a passage, so passages high in both lists rise. The top ${formatInt(fused.length)} ${nextStep}.`,
		durationMs: fusionStep?.latency_ms ?? null,
		usesLlm: false,
		lists: [
			rankedList("Fused ranking", "reciprocal rank fusion score", fused, {
				format: RECIPROCAL_RANK,
				keptIds: continuesToLlm ? idsOf(fused) : idsOf(result.chunks),
				tagsFor: fusionSources([
					{ title: "Vector", chunks: vectorChunks },
					{ title: "BM25", chunks: bm25Chunks },
				]),
				limit: POOL_LIMIT,
			}),
		],
	};
}

function rerankStage(result: RAGResult): WalkthroughStage {
	const rerankStep = firstStep(result, LLM_RERANK_STEP);
	const pool = detailChunkList(firstStep(result, RANK_FUSION_STEP), "chunks");
	const scored = detailChunkList(rerankStep, "scored_candidates");
	const kept = detailNumber(rerankStep, "kept") ?? result.chunks.length;
	return {
		id: "rerank",
		kind: "rerank",
		nodeLabel: "LLM rerank",
		caption: `An LLM re-scores all ${formatInt(scored.length)} candidates`,
		detail: `It reads every passage against the question and gives it 0 to 10. Watch the order change: only the top ${formatInt(kept)} are kept.${timeText(rerankStep?.latency_ms)}`,
		durationMs: rerankStep?.latency_ms ?? null,
		usesLlm: true,
		lists: [
			rankedList("Reranked", "LLM relevance score", scored, {
				format: LLM_SCORE,
				previousRanks: ranksOf(pool),
				keptIds: idsOf(result.chunks),
				limit: POOL_LIMIT,
			}),
		],
	};
}

function verdictTag(chunk: RetrievedChunk): EntryTag[] {
	const verdict = chunk.signals.evidence_verdict;
	if (verdict == null) return [];
	return [
		{
			label: verdict,
			tone: verdict === IRRELEVANT_VERDICT ? "irrelevant" : "relevant",
		},
	];
}

function judgeStage(result: RAGResult): WalkthroughStage {
	const judgeStep = firstStep(result, EVIDENCE_JUDGE_STEP);
	const pool = detailChunkList(firstStep(result, RANK_FUSION_STEP), "chunks");
	const scored = detailChunkList(judgeStep, "scored_candidates");
	const dropped = detailNumber(judgeStep, "dropped_irrelevant") ?? 0;
	const droppedNote = dropped
		? ` ${plural(dropped, "passage")} judged irrelevant are dropped.`
		: "";
	return {
		id: "judge",
		kind: "judge",
		nodeLabel: "Evidence judge",
		caption: `A judge weighs all ${formatInt(scored.length)} candidates`,
		detail: `It scores relevance, trust tier, status and staleness, and gives each passage a verdict.${droppedNote}${timeText(judgeStep?.latency_ms)}`,
		durationMs: judgeStep?.latency_ms ?? null,
		usesLlm: true,
		lists: [
			rankedList("Judged", "judge score and verdict", scored, {
				format: LLM_SCORE,
				previousRanks: ranksOf(pool),
				keptIds: idsOf(result.chunks),
				tagsFor: verdictTag,
				limit: POOL_LIMIT,
			}),
		],
	};
}

const hopsOf = (chunk: RetrievedChunk) => chunk.signals.graph_hops;

const hopsTag = (chunk: RetrievedChunk): EntryTag[] => {
	const hops = hopsOf(chunk);
	if (hops == null) return [];
	return [
		{
			label: hops === 0 ? "seed" : `${hops} hop${hops === 1 ? "" : "s"}`,
			tone: hops === 0 ? "relevant" : "neutral",
		},
	];
};

function graphConcepts(
	result: RAGResult,
	candidates: RetrievedChunk[],
): GraphConcept[] {
	const selectedPaths = new Set(
		result.chunks.map((chunk) => chunk.concept_path),
	);
	const conceptsByPath = new Map<string, GraphConcept>();
	for (const chunk of candidates) {
		const hops = hopsOf(chunk);
		if (hops == null || conceptsByPath.has(chunk.concept_path)) continue;
		conceptsByPath.set(chunk.concept_path, {
			conceptPath: chunk.concept_path,
			hops,
			passageId: chunk.chunk_id,
			isSelected: selectedPaths.has(chunk.concept_path),
		});
	}
	return [...conceptsByPath.values()];
}

function knowledgeGraphStages(result: RAGResult): WalkthroughStage[] {
	const seedStep = firstStep(result, GRAPH_SEED_STEP);
	const expandStep = firstStep(result, GRAPH_EXPAND_STEP);
	const rankStep = firstStep(result, GRAPH_RANK_STEP);
	const candidates = detailChunkList(rankStep, "chunks");
	const seeds = candidates.filter((chunk) => hopsOf(chunk) === 0);
	const concepts = graphConcepts(result, candidates);
	const neighborConcepts = concepts.filter(
		(concept) => concept.hops > 0,
	).length;
	const maxHops = detailNumber(expandStep, "max_hops") ?? 1;
	const decay = detailNumber(expandStep, "neighbor_score_decay");
	const totalCandidates =
		detailNumber(rankStep, "candidates") ?? candidates.length;
	return [
		{
			id: "seeds",
			kind: "search",
			nodeLabel: "Seeds",
			caption: `Vector search picks ${plural(seeds.length, "seed passage")}`,
			detail: `The closest passages by meaning become the starting points of the graph walk.${timeText(seedStep?.latency_ms)}`,
			durationMs: seedStep?.latency_ms ?? null,
			usesLlm: false,
			lists: [
				rankedList("Seeds", "similarity to the question", seeds, {
					format: VECTOR_SIMILARITY,
					limit: LIST_LIMIT,
				}),
			],
		},
		{
			id: "graph",
			kind: "graph",
			nodeLabel: "Graph walk",
			caption: `The graph adds ${plural(neighborConcepts, "linked concept")}`,
			detail: `From each seed concept, Neo4j follows document links up to ${plural(maxHops, "hop")}: ${formatInt(detailNumber(expandStep, "nodes") ?? 0)} concepts and ${formatInt(detailNumber(expandStep, "edges") ?? 0)} links in the neighborhood. Highlighted concepts end up in the prompt.`,
			durationMs: breakdownMs(result, "graph_traversal"),
			usesLlm: false,
			lists: [],
			graph: {
				concepts,
				nodes: detailNumber(expandStep, "nodes") ?? 0,
				edges: detailNumber(expandStep, "edges") ?? 0,
				maxHops,
			},
		},
		{
			id: "graph-rank",
			kind: "fusion",
			nodeLabel: "Hop decay",
			caption: `${formatInt(totalCandidates)} passages ranked by distance`,
			detail: `A neighbor n hops from a seed scores the best seed score × ${decay ?? "decay"}ⁿ, so seeds stay on top and far concepts sink. The top ${formatInt(result.chunks.length)} continue.`,
			durationMs: rankStep?.latency_ms ?? null,
			usesLlm: false,
			lists: [
				rankedList("Ranked candidates", "graph score", candidates, {
					format: VECTOR_SIMILARITY,
					keptIds: idsOf(result.chunks),
					tagsFor: hopsTag,
					limit: GRAPH_RANK_LIMIT,
				}),
			],
		},
	];
}

function multiQueryStages(result: RAGResult): WalkthroughStage[] {
	const variantsStep = firstStep(result, QUERY_VARIANTS_STEP);
	const variantDetail = variantsStep?.detail?.variants;
	const variants = Array.isArray(variantDetail)
		? [
				...new Set(
					variantDetail.filter(
						(variant): variant is string => typeof variant === "string",
					),
				),
			]
		: [];
	const searchSteps = stepsNamed(result, VECTOR_RETRIEVAL_STEP);
	let variantNumber = 0;
	const searches = searchSteps.map((step) => {
		const queryText =
			typeof step.detail?.query === "string" ? step.detail?.query : "";
		const isOriginal = queryText === result.query;
		if (!isOriginal) variantNumber += 1;
		return {
			title: isOriginal ? "Original question" : `Variant ${variantNumber}`,
			queryText,
			chunks: detailChunkList(step, "chunks"),
			latencyMs: step.latency_ms,
		};
	});
	const fusionStep = firstStep(result, RANK_FUSION_STEP);
	const fused = detailChunkList(fusionStep, "chunks");
	const searchesContaining = (chunk: RetrievedChunk): EntryTag[] => {
		const count = searches.filter((search) =>
			idsOf(search.chunks).has(chunk.chunk_id),
		).length;
		return [
			{
				label: `in ${count} of ${searches.length}`,
				tone: count > 1 ? "relevant" : "neutral",
			},
		];
	};
	const searchTime = searches.reduce(
		(runningTotal, search) => runningTotal + search.latencyMs,
		0,
	);
	return [
		{
			id: "variants",
			kind: "variants",
			nodeLabel: "Rewrites",
			caption: `The LLM rewrites the question ${plural(variants.length, "way")}`,
			detail: `Each rewrite asks for the same thing with different words, so passages phrased differently from the question can still be found.${timeText(variantsStep?.latency_ms)}`,
			durationMs: variantsStep?.latency_ms ?? null,
			usesLlm: true,
			lists: [],
			question: { text: result.query, variants },
		},
		{
			id: "searches",
			kind: "search",
			nodeLabel: `${searches.length} searches`,
			caption: `${formatInt(searches.length)} vector ${searches.length === 1 ? "search runs" : "searches run"}, one per wording`,
			detail: `Every wording is embedded and searched on its own.${timeText(searchTime)}`,
			durationMs: searchTime,
			usesLlm: false,
			lists: searches.map((search) =>
				rankedList(search.title, search.queryText, search.chunks, {
					format: VECTOR_SIMILARITY,
					limit: VARIANT_LIST_LIMIT,
				}),
			),
		},
		{
			id: "fusion",
			kind: "fusion",
			nodeLabel: "Fusion",
			caption: `Rank fusion keeps what the wordings agree on`,
			detail: `Passages found by several wordings collect more score. The top ${formatInt(fused.length)} become the context.`,
			durationMs: fusionStep?.latency_ms ?? null,
			usesLlm: false,
			lists: [
				rankedList("Fused ranking", "reciprocal rank fusion score", fused, {
					format: RECIPROCAL_RANK,
					keptIds: idsOf(result.chunks),
					tagsFor: searchesContaining,
					limit: LIST_LIMIT,
				}),
			],
		},
	];
}

function searchResultPassages(
	resultText: string,
	passages: Map<string, PassageInfo>,
): string[] {
	return resultText.split("\n").flatMap((line) => {
		const [chunkId, conceptPath, title, ...snippet] = line.split(
			SEARCH_RESULT_SEPARATOR,
		);
		const isResultLine =
			chunkId?.includes(CHUNK_ID_SEPARATOR) &&
			conceptPath?.endsWith(CONCEPT_FILE_EXTENSION);
		if (!isResultLine) return [];
		if (!passages.has(chunkId)) {
			passages.set(chunkId, {
				id: chunkId,
				conceptPath,
				label: title || conceptPath,
				text: snippet.join(SEARCH_RESULT_SEPARATOR),
			});
		}
		return [chunkId];
	});
}

function readDocumentId(
	name: string,
	toolArguments: Record<string, unknown>,
): string | null {
	const { concept_path: conceptPath, file_name: fileName } = toolArguments;
	if (name === "read_concept" && typeof conceptPath === "string")
		return `${conceptPath}${WHOLE_DOCUMENT_SUFFIX}`;
	if (name === "read_document" && typeof fileName === "string")
		return `${fileName}${SOURCE_DOCUMENT_SUFFIX}`;
	return null;
}

function toolPassages(
	name: string,
	toolArguments: Record<string, unknown>,
	resultText: string,
	passages: Map<string, PassageInfo>,
): string[] {
	if (name === "search") return searchResultPassages(resultText, passages);
	const documentId = readDocumentId(name, toolArguments);
	return documentId && passages.has(documentId) ? [documentId] : [];
}

export function toolArgumentsText(toolArguments: Record<string, unknown>) {
	const namedArgument = TOOL_ARGUMENT_KEYS.map(
		(key) => toolArguments[key],
	).find(
		(argumentValue): argumentValue is string =>
			typeof argumentValue === "string",
	);
	return namedArgument ?? Object.values(toolArguments).join(", ");
}

const TOOL_CAPTIONS: Record<string, (argumentsText: string) => string> = {
	search: (argumentsText) => `The agent searches for "${argumentsText}"`,
	read_concept: (argumentsText) => `The agent reads ${argumentsText} in full`,
	follow_links: (argumentsText) =>
		`The agent follows the links of ${argumentsText}`,
	read_document: (argumentsText) =>
		`The agent reads the original document ${argumentsText}`,
	query_table: (argumentsText) => `The agent queries a table: ${argumentsText}`,
};

const TOOL_DETAILS: Record<string, string> = {
	search:
		"A hybrid search; the agent only sees 500-character snippets of each hit.",
	read_concept:
		"The whole document enters the agent's context, not just a chunk.",
	follow_links: "The knowledge graph lists the concepts this one links to.",
	read_document:
		"The converted text of the uploaded file enters the agent's context.",
	query_table:
		"One read-only SQL query on a stored table; the rows come back exact.",
};

function agenticStages(
	result: RAGResult,
	passages: Map<string, PassageInfo>,
): WalkthroughStage[] {
	const toolSteps = stepsNamed(result, AGENT_TOOL_STEP);
	const toolStages = toolSteps.map((step, index): WalkthroughStage => {
		const name = step.step.split(":")[1] ?? "tool";
		const toolArguments = detailRecord(step, "arguments");
		const argumentsText = toolArgumentsText(toolArguments);
		const resultText =
			typeof step.detail?.result === "string" ? step.detail?.result : "";
		const passageIds = toolPassages(name, toolArguments, resultText, passages);
		const resultLines =
			name === "search"
				? []
				: resultText.slice(0, TOOL_PREVIEW_CHARS).split("\n").filter(Boolean);
		return {
			id: `tool-${index}`,
			kind: "tool",
			nodeLabel: `${index + 1}. ${name}`,
			caption: (
				TOOL_CAPTIONS[name] ??
				((text: string) => `The agent calls ${name}(${text})`)
			)(argumentsText),
			detail: `${TOOL_DETAILS[name] ?? ""}${timeText(step.latency_ms)}`,
			durationMs: step.latency_ms,
			usesLlm: false,
			lists: [],
			toolCall: { name, argumentsText, resultLines, passageIds },
		};
	});
	const doneStep = firstStep(result, AGENT_DONE_STEP);
	const stoppedAtCap = doneStep?.detail?.stop_reason === "iteration_cap";
	const reasoningMs = breakdownMs(result, "agent_reasoning");
	const decidingStage: WalkthroughStage = {
		id: "agent-decides",
		kind: "question",
		nodeLabel: "Enough?",
		caption: stoppedAtCap
			? "The agent hit its turn limit"
			: "The agent decides it has enough",
		detail: stoppedAtCap
			? "It ran out of turns, so it is forced to answer with what it collected."
			: `After ${plural(toolSteps.length, "tool call")}, it stops searching and answers.${reasoningMs === null ? "" : ` Choosing tools took ${formatMs(reasoningMs)} of LLM time.`}`,
		durationMs: reasoningMs,
		usesLlm: true,
		lists: [],
	};
	return [...toolStages, decidingStage];
}

export function buildWalkthrough(result: RAGResult): Walkthrough {
	const passages = new Map<string, PassageInfo>();
	registerPassages(passages, result.chunks);
	for (const step of result.trace) {
		registerPassages(passages, [
			...detailChunkList(step, "chunks"),
			...detailChunkList(step, "scored_candidates"),
		]);
	}
	const isAgentic = result.strategy === "agentic";
	const middleStages: Record<RAGResult["strategy"], () => WalkthroughStage[]> =
		{
			simple: () => [
				{
					id: "search",
					kind: "search",
					nodeLabel: "Vector search",
					caption: `Chroma returns the ${plural(result.chunks.length, "closest passage")}`,
					detail: `It compares the question vector with every stored chunk and keeps the nearest by cosine similarity, fetching and comparing in one call.${timeText(breakdownMs(result, "vector_search"))}`,
					durationMs: breakdownMs(result, "vector_search"),
					usesLlm: false,
					lists: [
						rankedList(
							"Nearest chunks",
							"similarity to the question",
							result.chunks,
							{
								format: VECTOR_SIMILARITY,
								keptIds: idsOf(result.chunks),
								limit: LIST_LIMIT,
							},
						),
					],
				},
			],
			hybrid_bm25: () => [
				hybridSearchStage(result),
				hybridFusionStage(result, false),
			],
			hybrid_bm25_rerank: () => [
				hybridSearchStage(result),
				hybridFusionStage(result, true),
				rerankStage(result),
			],
			evidence_judge: () => [
				hybridSearchStage(result),
				hybridFusionStage(result, true),
				judgeStage(result),
			],
			knowledge_graph: () => knowledgeGraphStages(result),
			multi_query: () => multiQueryStages(result),
			agentic: () => agenticStages(result, passages),
		};
	const stages = [
		questionStage(result, !isAgentic),
		...middleStages[result.strategy](),
		contextStage(result, isAgentic),
		answerStage(result, isAgentic),
	];
	return { stages, passages };
}

export interface PassageAppearance {
	stage: WalkthroughStage;
	stageIndex: number;
	summary: string;
	outcome: EntryOutcome | "absent";
}

function listAppearance(
	stage: WalkthroughStage,
	stageIndex: number,
	passageId: string,
): PassageAppearance | null {
	const matches = stage.lists.flatMap((list) => {
		const entry = list.entries.find(
			(candidate) => candidate.passageId === passageId,
		);
		return entry ? [{ list, entry }] : [];
	});
	if (matches.length === 0) return null;
	const summary = matches
		.map(({ list, entry }) => {
			const listName = stage.lists.length > 1 ? `${list.title} ` : "";
			const score = entry.scoreLabel ? `, ${entry.scoreLabel}` : "";
			return `${listName}#${entry.rank}${score}`;
		})
		.join(" · ");
	return { stage, stageIndex, summary, outcome: matches[0].entry.outcome };
}

export function appearanceIn(
	stage: WalkthroughStage,
	stageIndex: number,
	passageId: string,
	passage: PassageInfo | undefined,
): PassageAppearance {
	const absent: PassageAppearance = {
		stage,
		stageIndex,
		summary: "not here",
		outcome: "absent",
	};
	if (stage.graph) {
		const concept = stage.graph.concepts.find(
			(candidate) => candidate.conceptPath === passage?.conceptPath,
		);
		if (!concept) return absent;
		const summary =
			concept.hops === 0
				? "seed"
				: `${concept.hops} hop${concept.hops === 1 ? "" : "s"}`;
		return { stage, stageIndex, summary, outcome: "neutral" };
	}
	if (stage.toolCall) {
		const position = stage.toolCall.passageIds.indexOf(passageId);
		return position === -1
			? absent
			: {
					stage,
					stageIndex,
					summary: `result #${position + 1}`,
					outcome: "neutral",
				};
	}
	if (stage.answer) {
		const isCited = Boolean(
			passage && stage.answer.citedPaths.includes(passage.conceptPath),
		);
		return {
			stage,
			stageIndex,
			summary: isCited ? "cited" : "not cited",
			outcome: isCited ? "kept" : "absent",
		};
	}
	return listAppearance(stage, stageIndex, passageId) ?? absent;
}
