/*
 * The runs behind the results of the sample experiment: one answer for each contender and question, with its
 * judge score, time and cost. Every tab of the results counts from RUNS, so the tabs always agree.
 */
import { SAMPLE_CASES, SAMPLE_CONTENDERS, isRight, totalSeconds } from "./sample";
import { CATEGORIES, PASSAGES, QUESTIONS, REFUSAL, type CategoryId, type SampleQuestion } from "./sample-questions";

const randomFrom = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export const BASELINE = SAMPLE_CONTENDERS.findIndex((contender) => contender.baseline);
export const CONTENDER_INDEXES = SAMPLE_CONTENDERS.map((_, contender) => contender);

/* The latency components of each contender in milliseconds, as the server names them. They add up to its stages. */
export type StageGroup = "embedding" | "search" | "scoring" | "llm_steps" | "answer";
export const STAGE_GROUPS: readonly { id: StageGroup; label: string }[] = [
	{ id: "embedding", label: "Embedding" },
	{ id: "search", label: "Database fetch and search" },
	{ id: "scoring", label: "Scoring and ranking" },
	{ id: "llm_steps", label: "LLM steps before the answer" },
	{ id: "answer", label: "Answer generation" },
];
const GROUP_OF: Readonly<Record<string, StageGroup>> = {
	query_embedding: "embedding",
	vector_search: "search",
	lexical_search: "search",
	tool_read: "search",
	candidate_ranking: "scoring",
	reranking: "scoring",
	agent_reasoning: "llm_steps",
	answer_generation: "answer",
};
const COMPONENTS: readonly Readonly<Record<string, number>>[] = [
	{ query_embedding: 12, vector_search: 26, lexical_search: 9, candidate_ranking: 3, reranking: 190, answer_generation: 1860 },
	{ query_embedding: 12, vector_search: 26, lexical_search: 9, candidate_ranking: 3, reranking: 160, answer_generation: 1690 },
	{ tool_read: 30, agent_reasoning: 2070, answer_generation: 1900 },
	{ query_embedding: 12, vector_search: 26, candidate_ranking: 2, answer_generation: 1160 },
];

export interface SampleRun {
	right: boolean;
	/** Correct, the judge score, from 0 to 100. */
	score: number;
	milliseconds: number;
	cost: number;
}

/* How the judge scores the right answers of each contender: the middle, and how far they spread. */
const RIGHT_SCORES = [
	[96, 3],
	[92, 7],
	[92, 7],
	[84, 15],
] as const;
/* The scores that other sections of the landing name: case 17 of the baseline and case 23 of Simple. */
const KNOWN_SCORES: Readonly<Record<string, number>> = { "1:17": 97, "3:23": 12 };

/** Random factors with a mean of exactly 1, so the runs keep the mean of their contender. */
const spread = (random: () => number, width: number) => {
	const factors = QUESTIONS.map(() => 1 - width / 2 + random() ** 1.6 * width * 1.35);
	const middle = mean(factors);
	return factors.map((factor) => factor / middle);
};

/** RUNS[contender][question - 1] */
export const RUNS: readonly (readonly SampleRun[])[] = SAMPLE_CONTENDERS.map((contender, c) => {
	const random = randomFrom(71 + c * 17);
	const times = spread(random, 0.8);
	const costs = spread(random, 0.6);
	return QUESTIONS.map(({ id }, q) => {
		const right = isRight(c, id);
		const [middle, reach] = RIGHT_SCORES[c];
		const drawn = right ? Math.min(99, middle + (random() * 2 - 1) * reach) : 14 + random() * 30;
		return {
			right,
			score: KNOWN_SCORES[`${c}:${id}`] ?? Math.round(drawn),
			milliseconds: totalSeconds(contender) * 1000 * times[q],
			cost: (contender.cost / SAMPLE_CASES) * costs[q],
		};
	});
});

/* Latency */
const percentile = (sorted: readonly number[], share: number) => sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
const statisticsOf = (values: readonly number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	return [mean(values), percentile(sorted, 0.5), percentile(sorted, 0.9), percentile(sorted, 0.99)];
};
/** Mean, p50, p90 and p99 of the whole answer, then of each component. */
export const LATENCY = SAMPLE_CONTENDERS.map((contender, c) => {
	const times = RUNS[c].map((run) => run.milliseconds);
	const share = times.map((time) => time / (totalSeconds(contender) * 1000));
	return {
		total: statisticsOf(times),
		stages: STAGE_GROUPS.map((group) => ({
			...group,
			milliseconds: Object.entries(COMPONENTS[c]).reduce((sum, [name, time]) => sum + (GROUP_OF[name] === group.id ? time : 0), 0),
		})).filter((stage) => stage.milliseconds > 0),
		components: Object.entries(COMPONENTS[c]).map(([name, time]) => ({ name, statistics: statisticsOf(share.map((factor) => factor * time)) })),
	};
});

/* Scoreboard: the metrics of the console, in its groups and its order. */
type ColumnFormat = "percent" | "score" | "count" | "seconds" | "cost";
export interface ScoreColumn {
	label: string;
	format: ColumnFormat;
	lowerIsBetter?: true;
	values: readonly number[];
}
const percent = (label: string, values: readonly number[]): ScoreColumn => ({ label, format: "percent", values });
const score = (label: string, values: readonly number[]): ScoreColumn => ({ label, format: "score", values });
export const SCOREBOARD_GROUPS: readonly { label: string; icon: string; columns: readonly ScoreColumn[] }[] = [
	{
		label: "Judge",
		icon: "scale",
		columns: [
			percent(
				"Correct",
				SAMPLE_CONTENDERS.map((contender) => contender.correct),
			),
			percent("Complete", [82, 77, 79, 64]),
			percent("Faithful", [94, 93, 88, 90]),
			percent("Relevant", [96, 95, 93, 88]),
		],
	},
	{
		label: "Answer",
		icon: "message-square",
		columns: [score("ROUGE-L", [0.62, 0.59, 0.55, 0.48]), percent("Token recall", [84, 80, 79, 68]), percent("Sentence support", [93, 92, 85, 88])],
	},
	{
		label: "Retrieval",
		icon: "document",
		columns: [
			percent("Hit@k", [97, 91, 94, 78]),
			percent("Precision@k", [21, 38, 33, 29]),
			percent("Source recall", [91, 84, 87, 68]),
			score("MRR", [0.78, 0.76, 0.71, 0.54]),
			score("nDCG", [0.83, 0.79, 0.74, 0.58]),
		],
	},
	{
		label: "Grounding",
		icon: "shield-check",
		columns: [
			percent("Passed checks", [92, 93, 85, 88]),
			{ label: "Unsupported figures", format: "count", lowerIsBetter: true, values: [0.1, 0.1, 0.3, 0.2] },
			{ label: "Hallucinated", format: "percent", lowerIsBetter: true, values: [3, 3, 6, 5] },
		],
	},
	{
		label: "Cost",
		icon: "coins",
		columns: [
			{ label: "Latency", format: "seconds", lowerIsBetter: true, values: LATENCY.map((row) => row.total[0]) },
			{ label: "Latency p90", format: "seconds", lowerIsBetter: true, values: LATENCY.map((row) => row.total[2]) },
			{ label: "Tokens", format: "count", lowerIsBetter: true, values: [2442, 1352, 6180, 1236] },
			{ label: "Cost", format: "cost", lowerIsBetter: true, values: SAMPLE_CONTENDERS.map((contender) => contender.cost / SAMPLE_CASES) },
		],
	},
];

/* Head to head: the better answer wins a question. Answers less than 10 points apart are a tie, which the rule decides. */
export type TieBreak = "latency" | "cost";
const QUALITY_MARGIN = 10;
const EVEN_BAND = [0.45, 0.55] as const;
const priceOf = (run: SampleRun, tie: TieBreak) => (tie === "cost" ? run.cost : run.milliseconds);
const isTie = (first: SampleRun, second: SampleRun) => Math.abs(first.score - second.score) < QUALITY_MARGIN;
const beats = (first: SampleRun, second: SampleRun, tie: TieBreak) =>
	isTie(first, second) ? priceOf(first, tie) < priceOf(second, tie) : first.score > second.score;

export const winRateOf = (row: number, column: number, tie: TieBreak, among: readonly SampleQuestion[] = QUESTIONS) =>
	among.filter(({ id }) => beats(RUNS[row][id - 1], RUNS[column][id - 1], tie)).length / among.length;
export const pairingOf = (rate: number) => (rate > EVEN_BAND[1] ? "win" : rate < EVEN_BAND[0] ? "loss" : "even");

const PAIRS = CONTENDER_INDEXES.flatMap((first) => CONTENDER_INDEXES.slice(first + 1).map((second) => [first, second] as const));
export const COMPARISONS = PAIRS.length * SAMPLE_CASES;
export const TIES = PAIRS.reduce((sum, [first, second]) => sum + RUNS[first].filter((run, q) => isTie(run, RUNS[second][q])).length, 0);
/** The ties whose winner changes with the rule, the best answers first. */
export const TIE_EXAMPLES = PAIRS.flatMap((pair) =>
	QUESTIONS.flatMap(({ id, question }) => {
		const [first, second] = pair.map((contender) => RUNS[contender][id - 1]);
		if (!isTie(first, second) || first.milliseconds < second.milliseconds === first.cost < second.cost) return [];
		return [{ question, pair, quality: first.score + second.score }];
	}),
).sort((a, b) => b.quality - a.quality);
export const tieWinnerOf = (example: (typeof TIE_EXAMPLES)[number], tie: TieBreak) =>
	[...example.pair].sort((a, b) => {
		const q = QUESTIONS.findIndex((item) => item.question === example.question);
		return priceOf(RUNS[a][q], tie) - priceOf(RUNS[b][q], tie);
	})[0];

/* Categories: the report card. */
export type MeasureId = "right" | "win_rate" | "correct" | "latency" | "cost";
export const MEASURES: readonly { id: MeasureId; label: string; isShare: boolean; meaning: string }[] = [
	{ id: "right", label: "Right answers", isShare: true, meaning: "How many questions it answered right. Right: the judge gave the answer 50% or more." },
	{
		id: "win_rate",
		label: "Win rate",
		isShare: true,
		meaning: "How often its answer beats the answer of another contender. When both are equally good, the faster one wins.",
	},
	{
		id: "correct",
		label: "Correct",
		isShare: true,
		meaning: "How well the answer matches the expected answer. The average over the questions of each category.",
	},
	{ id: "latency", label: "Latency", isShare: false, meaning: "Mean time per answer. The average over the questions of each category." },
	{ id: "cost", label: "Cost", isShare: false, meaning: "Mean pipeline cost per answer, without the judge. The average over the questions of each category." },
];
export const questionsOf = (category: CategoryId) => QUESTIONS.filter((item) => item.category === category);
const measured = (measure: MeasureId, category: CategoryId, contender: number) => {
	const questions = questionsOf(category);
	const runs = questions.map(({ id }) => RUNS[contender][id - 1]);
	if (measure === "right") return runs.filter((run) => run.right).length / runs.length;
	if (measure === "win_rate")
		return mean(CONTENDER_INDEXES.filter((other) => other !== contender).map((other) => winRateOf(contender, other, "latency", questions)));
	return mean(runs.map((run) => (measure === "correct" ? run.score / 100 : measure === "latency" ? run.milliseconds : run.cost)));
};
export type Grade = "strong" | "mixed" | "weak";
/** The grade of each contender: a share on a fixed scale, a time or a cost against the best of its category. */
export const reportCardOf = (measure: MeasureId) =>
	CATEGORIES.map((category) => {
		const values = CONTENDER_INDEXES.map((contender) => measured(measure, category.id, contender));
		const isShare = MEASURES.some((item) => item.id === measure && item.isShare);
		const best = Math.min(...values);
		const gradeOf = (value: number): Grade => {
			if (isShare) return value >= 0.8 ? "strong" : value >= 0.5 ? "mixed" : "weak";
			return value <= best * 1.25 ? "strong" : value <= best * 1.5 ? "mixed" : "weak";
		};
		return { ...category, count: questionsOf(category.id).length, cells: values.map((value) => ({ value, grade: gradeOf(value) })) };
	});

/* Setup: every setting of every contender, group by group, as the Setup tab lists them. null: not used. */
const HYBRID_ONLY = (value: string): readonly (string | null)[] => [value, value, null, null];
const EVERY = (value: string) => [value, value, value, value];
/** Just grep reads the files, so it has no index setting. */
const INDEXED = (value: string): readonly (string | null)[] => [value, value, null, value];
export const SETUP: readonly { label: string; rows: readonly { id: string; label: string; values: readonly (string | null)[] }[] }[] = [
	{ label: "Architecture", rows: [{ id: "strategy", label: "Architecture", values: ["Hybrid + rerank", "Hybrid + rerank", "Just grep", "Simple"] }] },
	{
		label: "Index",
		rows: [
			{ id: "embedding", label: "Embedding model", values: INDEXED("BAAI/bge-m3") },
			{ id: "store", label: "Vector store", values: INDEXED("Qdrant") },
			{ id: "chunking", label: "Chunking", values: ["Recursive", "Recursive", null, "Semantic · p95"] },
			{ id: "vector_size", label: "Vector size", values: INDEXED("Full size") },
			{ id: "vector_format", label: "Vector format", values: INDEXED("float32") },
			{ id: "chunks", label: "Chunks", values: ["412", "412", null, "358"] },
		],
	},
	{ label: "Query enrichment", rows: [{ id: "techniques", label: "Techniques", values: EVERY("None") }] },
	{
		label: "Parameters",
		rows: [
			{ id: "fusion", label: "Fusion method", values: HYBRID_ONLY("Reciprocal rank") },
			{ id: "rerank_candidates", label: "Candidates to rerank", values: HYBRID_ONLY("40") },
			{ id: "top_k", label: "Passages per answer", values: ["10", "5", null, "5"] },
			{ id: "minimum_score", label: "Minimum passage score", values: ["30%", "30%", null, "0%"] },
			{ id: "context", label: "Context", values: ["Inject passages", "Inject passages", null, "Inject passages"] },
			{ id: "agent_turns", label: "Maximum agent turns", values: [null, null, "8", null] },
			{ id: "result_characters", label: "Characters per tool result", values: [null, null, "4,000", null] },
		],
	},
	{
		label: "Models",
		rows: [
			{ id: "llm", label: "Language model", values: EVERY("claude-haiku-5-5") },
			{ id: "rerank", label: "Rerank", values: HYBRID_ONLY("BAAI/bge-reranker-v2-m3") },
		],
	},
	{ label: "Prompts", rows: [{ id: "approach", label: "Answer approach", values: EVERY("Direct") }] },
];
export const changedCountOf = (contender: number) =>
	SETUP.flatMap((group) => group.rows).filter((item) => item.values[contender] !== null && item.values[contender] !== item.values[BASELINE]).length;

/* The pipeline of each contender, stage by stage, with the settings that sit under each stage. */
type Tone = "retrieval" | "fusion" | "scoring" | "model";
const HYBRID_PIPELINE: readonly { stages: readonly (readonly [string, Tone])[]; settings: readonly string[] }[] = [
	{
		stages: [
			["Vector search", "retrieval"],
			["BM25", "retrieval"],
		],
		settings: ["embedding", "store", "chunking"],
	},
	{ stages: [["Rank fusion", "fusion"]], settings: ["fusion"] },
	{ stages: [["Rerank", "scoring"]], settings: ["rerank", "rerank_candidates"] },
	{ stages: [["Select passages", "scoring"]], settings: ["top_k", "minimum_score"] },
	{ stages: [["Answer", "model"]], settings: ["llm", "context", "approach"] },
];
export const PIPELINES = [
	HYBRID_PIPELINE,
	HYBRID_PIPELINE,
	[
		{ stages: [["Agent turn", "model"]], settings: ["llm", "agent_turns"] },
		{ stages: [["Grep, list and read files", "retrieval"]], settings: ["result_characters"] },
		{ stages: [["Forced answer", "model"]], settings: ["approach"] },
	],
	[
		{ stages: [["Vector search", "retrieval"]], settings: ["embedding", "store", "chunking"] },
		{ stages: [["Select passages", "scoring"]], settings: ["top_k", "minimum_score"] },
		{ stages: [["Answer", "model"]], settings: ["llm", "context", "approach"] },
	],
] satisfies readonly (typeof HYBRID_PIPELINE)[];

export const SHARED_SETUP: readonly (readonly [string, string, "mono"?])[] = [
	["Knowledge base", "finance-docs"],
	["Test set", "Finance questions"],
	["Scoring", "Judge on · Context similarity on · Hallucination check on"],
	["Judge", "typesafe/jev", "mono"],
	["Parallel runs", "4", "mono"],
	["Request timeout", "120.00 s", "mono"],
	["Attempts per model call", "3", "mono"],
	["Random seed", "20261016", "mono"],
];
export const MODELS_USED: readonly (readonly [string, string, string, string])[] = [
	["LLM", "claude-haiku-5-5", "anthropic", "Chosen for this role"],
	["Embedding", "BAAI/bge-m3", "local", "Chosen for this role"],
	["Rerank", "BAAI/bge-reranker-v2-m3", "local", "Chosen for this role"],
	["Judge", "typesafe/jev", "openrouter", "Chosen for this role"],
];
export const STORES_USED: readonly (readonly [string, string, string])[] = [
	["Vector store", "Qdrant", "1.19.0"],
	["Lexical store", "SQLite FTS5 (default)", "3.46.1"],
];

/* The audit of one answer: what each stage of the run read, wrote and dropped, as run-audit.ts of the console reads it. */
export type ThreadKind = "same" | "up" | "down" | "agreed" | "derived" | "found" | "dropped";
export interface AuditItem {
	id: string;
	label: string;
	detail: string;
	rank?: number;
	text?: string;
}
export interface AuditStage {
	step: string;
	label: string;
	does: string;
	tone: "retrieval" | "scoring" | "model";
	/** Stages that run at the same time share a number. */
	parallel?: number;
	milliseconds?: number;
	model?: string;
	tokens?: string;
	cost?: number;
	unitIn: readonly [string, string];
	unitOut: readonly [string, string];
	input: readonly AuditItem[];
	output: readonly AuditItem[];
	dropped: readonly AuditItem[];
	droppedLabel: string;
	/** The real sizes, when a list shows only its first items. */
	sizes: { input: number; output: number; dropped: number };
	kindOf: (id: string) => ThreadKind;
	answer?: string;
	prompt?: string;
}

const LISTED = 10;
const FOUND = 20;
const MINIMUM_SCORE = 30;
const QUESTION_UNIT = ["question", "questions"] as const;
const QUERY = ["query", "queries"] as const;
const PASSAGE = ["passage", "passages"] as const;
const CITATION = ["citation", "citations"] as const;
const PROMPT = ["prompt", "prompts"] as const;
const CALL = ["call", "calls"] as const;
const passage = (file: string, rank: number, detail: string): AuditItem => ({ id: file, label: file, rank, detail, text: PASSAGES[file] });
const scoreAt = (first: number, last: number, position: number) => `${Math.round(first - ((first - last) * position) / (LISTED - 1))}%`;

const shuffled = (files: readonly string[], random: () => number) => {
	const rest = [...files];
	return files.map(() => rest.splice(Math.floor(random() * rest.length), 1)[0]);
};
/** Puts each file at a place of the list, counted from 0. */
const placed = (list: readonly string[], places: readonly (readonly [string, number])[]) => {
	const result = list.filter((file) => !places.some(([moved]) => moved === file));
	for (const [file, place] of [...places].sort((a, b) => a[1] - b[1])) result.splice(place, 0, file);
	return result;
};

export function auditOf(contender: number, id: number): AuditStage[] {
	const { question, sources, answer, wrong } = QUESTIONS[id - 1];
	const run = RUNS[contender][id - 1];
	const random = randomFrom(id * 101 + (contender > 1 ? contender : 0));
	const others = shuffled(
		Object.keys(PASSAGES).filter((file) => !sources.includes(file)),
		random,
	);
	/* A wrong answer has a cause: the last expected source never reached the model. */
	const lost = run.right ? undefined : sources.at(-1);
	const reached = sources.filter((file) => file !== lost);
	const text = run.right ? answer : (wrong ?? REFUSAL);
	const isRefusal = text === REFUSAL;
	const stages: AuditStage[] = [];
	const plain = { dropped: [] as AuditItem[], droppedLabel: "Dropped" };
	const ask: AuditItem = { id: "question", label: question, detail: "" };

	const finish = (evidence: readonly AuditItem[], total: number) => {
		const spent = stages.filter((stage, i) => i === 0 || stage.parallel === undefined || stages[i - 1].parallel !== stage.parallel);
		const cited = isRefusal ? [] : evidence.filter((item) => reached.includes(item.id));
		const output = isRefusal || cited.length > 0 ? cited : evidence.slice(0, 1);
		const uncited = evidence.filter((item) => !output.includes(item)).map((item) => ({ ...item, detail: "Not cited" }));
		const promptTokens = contender === 2 ? 5900 : total * 220 + 184;
		if (contender !== 2)
			stages.push({
				step: "answer.generate",
				label: "Prompt sent",
				does: "Built the prompt that the answer model read, from the passages on the left.",
				tone: "model",
				unitIn: PASSAGE,
				unitOut: PROMPT,
				input: evidence,
				output: [{ id: "prompt", label: "answer.generate", detail: "a41f09c2" }],
				...plain,
				sizes: { input: evidence.length, output: 1, dropped: 0 },
				kindOf: () => "same",
				prompt: `Question: ${question}\n\n${evidence.map((item, i) => `[${i + 1}] ${item.label}\n${item.text}`).join("\n\n")}`,
			});
		stages.push({
			step: contender === 2 ? "agent.done" : "answer.synthesize",
			label: "Answer",
			does: "Wrote the answer. The passages on the right are the ones it cites.",
			tone: "model",
			milliseconds: run.milliseconds - spent.reduce((sum, stage) => sum + (stage.milliseconds ?? 0), 0),
			model: "claude-haiku-5-5",
			tokens: `${promptTokens.toLocaleString("en-US")} in · ${Math.round(text.length / 3.4) + 12} out tokens`,
			cost: run.cost,
			unitIn: PASSAGE,
			unitOut: CITATION,
			input: evidence,
			output,
			dropped: uncited,
			droppedLabel: "Not cited",
			sizes: { input: evidence.length, output: output.length, dropped: uncited.length },
			kindOf: () => "agreed",
			answer: text,
		});
		return stages;
	};

	if (contender === 2) {
		const seen: AuditItem[] = [];
		const grep = (pattern: string, milliseconds: number) => {
			const matches = new RegExp(pattern, "i");
			const found = Object.keys(PASSAGES)
				.filter((file) => file !== lost && matches.test(PASSAGES[file]))
				.sort((a, b) => Number(reached.includes(b)) - Number(reached.includes(a)))
				.slice(0, 5);
			const output = found.filter((file) => !seen.some((item) => item.id === file)).map((file, i) => passage(file, i + 1, "Matched"));
			seen.push(...output);
			stages.push({
				step: "agent.tool:grep",
				label: "Tool call · grep",
				does: "The agent called a tool and read what it returned.",
				tone: "retrieval",
				milliseconds,
				unitIn: CALL,
				unitOut: PASSAGE,
				input: [{ id: "arguments", label: JSON.stringify({ pattern }), detail: "arguments" }],
				output,
				...plain,
				sizes: { input: 1, output: output.length, dropped: 0 },
				kindOf: () => "derived",
			});
		};
		const wordsOf = (words: string) => words.match(/\p{L}{5,}/gu) ?? words.match(/\p{L}{3,}/gu) ?? [];
		grep(wordsOf(question).slice(-3).join("|"), 13);
		/* It searches again with other words when the first pattern missed an expected source. */
		const unseen = reached.find((file) => !seen.some((item) => item.id === file));
		if (unseen) grep(wordsOf(PASSAGES[unseen]).slice(0, 2).join("|"), 11);
		const read = seen.find((item) => reached.includes(item.id)) ?? seen[0];
		if (!read) return finish(seen, 0);
		stages.push({
			step: "agent.tool:read_file",
			label: "Tool call · read_file",
			does: "The agent called a tool and read what it returned.",
			tone: "retrieval",
			milliseconds: 6,
			unitIn: CALL,
			unitOut: PASSAGE,
			input: [{ id: "arguments", label: JSON.stringify({ path: read.label }), detail: "arguments" }],
			output: [{ ...read, rank: 1, detail: "Read" }],
			...plain,
			sizes: { input: 1, output: 1, dropped: 0 },
			kindOf: () => "derived",
		});
		return finish(seen, seen.length);
	}

	stages.push({
		step: "query",
		label: "Query",
		does: "Searched the question as written, with no enrichment.",
		tone: "retrieval",
		unitIn: QUESTION_UNIT,
		unitOut: QUERY,
		input: [ask],
		output: [{ ...ask, id: "query" }],
		...plain,
		sizes: { input: 1, output: 1, dropped: 0 },
		kindOf: () => "same",
	});
	const searched = "Searched the index with the queries on the left and ranked what it found.";

	if (contender === 3) {
		const kept = 5;
		const ranking = placed(
			others,
			reached.map((file, i) => [file, i * 2 + Math.floor(random() * 2)] as const),
		).slice(0, LISTED);
		const items = ranking.map((file, i) => passage(file, i + 1, scoreAt(66, 41, i)));
		if (lost) items[LISTED - 1] = passage(lost, 14, "#14");
		const output = items.slice(0, kept);
		stages.push({
			step: "retrieve.vector",
			label: "Vector search",
			does: searched,
			tone: "retrieval",
			milliseconds: 38,
			unitIn: QUERY,
			unitOut: PASSAGE,
			input: [{ ...ask, id: "query" }],
			output,
			dropped: items.slice(kept).map((item) => ({ ...item, detail: item.id === lost ? "#14, below the cut" : "Below the cut" })),
			droppedLabel: "Below the cut",
			sizes: { input: 1, output: kept, dropped: FOUND - kept },
			kindOf: () => "derived",
		});
		return finish(output, kept);
	}

	const kept = contender === 0 ? 10 : 5;
	const orgChartCase = id === 17;
	const orgChart = "people/org-chart.md";
	const pool = orgChartCase ? others.filter((file) => file !== orgChart) : others;
	const vector = placed(pool, [
		...sources.map((file, i) => [file, 1 + i * 2 + Math.floor(random() * 2)] as const),
		...(orgChartCase ? [[orgChart, 0] as const] : []),
	]).slice(0, LISTED);
	const lexicalPool = placed(
		pool,
		pool.slice(0, 3).map((file, i) => [file, 6 + i] as const),
	);
	const lexical = placed(lexicalPool, [
		...sources.map((file, i) => [file, i * 3 + 1 + Math.floor(random() * 2)] as const),
		...(orgChartCase ? [[orgChart, 0] as const] : []),
	]).slice(0, LISTED);
	for (const [name, list, first, last, time, step] of [
		["Vector search", vector, 71, 44, 38, "retrieve.vector"],
		["BM25 search", lexical, 100, 22, 9, "retrieve.bm25"],
	] as const)
		stages.push({
			step,
			label: name,
			does: searched,
			tone: "retrieval",
			parallel: 1,
			milliseconds: time,
			unitIn: QUERY,
			unitOut: PASSAGE,
			input: [{ ...ask, id: "query" }],
			output: list.map((file, i) => passage(file, i + 1, scoreAt(first, last, i))),
			...plain,
			sizes: { input: 1, output: FOUND, dropped: 0 },
			kindOf: () => "derived",
		});

	const smoothing = 60;
	const weight = (file: string) => [vector, lexical].reduce((sum, list) => sum + (list.includes(file) ? 1 / (smoothing + list.indexOf(file) + 1) : 0), 0);
	const union = [...new Set([...vector, ...lexical])];
	const fused = [...union].sort((a, b) => weight(b) - weight(a));
	const unique = orgChartCase ? 31 : 26 + (id % 7);
	const fusedItems = fused.slice(0, LISTED).map((file, i) => passage(file, i + 1, `${Math.round((weight(file) / weight(fused[0])) * 100)}%`));
	const ranksOf = (file: string) =>
		[["Vector search", vector] as const, ["BM25 search", lexical] as const]
			.flatMap(([name, list]) => (list.includes(file) ? [`${name} ${list.indexOf(file) + 1}`] : []))
			.join(" · ");
	stages.push({
		step: "fuse.reciprocal_rank_fusion",
		label: "Fuse",
		does: "Merged the parallel lists into one ranking. A passage that several lists found ranks higher.",
		tone: "retrieval",
		milliseconds: 1,
		unitIn: PASSAGE,
		unitOut: PASSAGE,
		input: union.filter((file) => fused.indexOf(file) < LISTED).map((file) => ({ ...passage(file, 0, ranksOf(file)), rank: undefined })),
		output: fusedItems,
		...plain,
		sizes: { input: unique, output: unique, dropped: 0 },
		kindOf: (file) => (vector.includes(file) && lexical.includes(file) ? "agreed" : "same"),
	});

	const shown = fusedItems.map((item) => item.id);
	const inOrder = [
		...reached,
		...shown.filter((file) => !sources.includes(file) && file !== orgChart),
		...(shown.includes(orgChart) && !sources.includes(orgChart) ? [orgChart] : []),
	];
	const lastOrder = lost ? [...inOrder.filter((file) => file !== lost), lost] : inOrder;
	const reranked = lastOrder.slice(0, LISTED);
	const orgPlace = reranked.indexOf(orgChart);
	const final = orgChartCase && orgPlace >= 0 ? placed(reranked, [[orgChart, 8]]) : reranked;
	const strong = isRefusal ? 46 : 94;
	const scoreOf = (i: number) => (i < reached.length ? strong - i * 6 : Math.max(8, (isRefusal ? 44 : 78) - i * (contender === 0 ? 5 : 8)));
	const rerankedItems = final.map((file, i) => {
		const value = file === lost ? 24 : orgChartCase && file === orgChart ? 21 : scoreOf(i);
		return { item: passage(file, file === lost ? 13 : i + 1, `${value}%`), value };
	});
	stages.push({
		step: "rerank.cross_encoder",
		label: "Rerank",
		does: "Scored the passages again and reordered them.",
		tone: "scoring",
		milliseconds: (contender === 0 ? 190 : 160) + (id % 9) - 4,
		model: "BAAI/bge-reranker-v2-m3",
		unitIn: PASSAGE,
		unitOut: PASSAGE,
		input: fusedItems,
		output: rerankedItems.map(({ item }) => item),
		...plain,
		sizes: { input: unique, output: unique, dropped: 0 },
		kindOf: (file) => {
			const [before, after] = [shown.indexOf(file), final.indexOf(file)];
			return after < before ? "up" : after > before ? "down" : "same";
		},
	});
	const passes = rerankedItems.map(({ item, value }, i) => item.id !== lost && value >= MINIMUM_SCORE && i < kept);
	const evidence = rerankedItems.filter((_, i) => passes[i]).map(({ item }) => item);
	const cut = rerankedItems
		.filter((_, i) => !passes[i])
		.map(({ item, value }) => ({ ...item, detail: value < MINIMUM_SCORE ? "Below the minimum score" : "Cut by top_k" }));
	stages.push({
		step: "select.context",
		label: "Select",
		does: "Kept the passages that reach the model and dropped the rest, with the reason.",
		tone: "scoring",
		milliseconds: 1,
		unitIn: PASSAGE,
		unitOut: PASSAGE,
		input: rerankedItems.map(({ item }) => item),
		output: evidence,
		dropped: cut,
		droppedLabel: "Dropped",
		sizes: { input: unique, output: evidence.length, dropped: unique - evidence.length },
		kindOf: () => "same",
	});
	return finish(evidence, evidence.length);
}
