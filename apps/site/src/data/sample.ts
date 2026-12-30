/*
 * The sample that every section of the landing shows, and the facts of the product it names. It is one
 * experiment: the finance-docs knowledge base, 40 cases, the four contenders of SAMPLE_CONTENDERS. The
 * hero, the run, the agent session, the judge and the audit use the same names and the same numbers.
 */
import type { IconName } from "../icons/icon-drawings";
import { type LogoKey, PROVIDERS } from "./logos";

export { MCP_HOSTS, MCP_PORT } from "./agent-pairs";
export { PROVIDERS, STORES } from "./logos";

export const REPOSITORY = "https://github.com/i-have-a-noctule/ragson";
export const LICENSE_URL = `${REPOSITORY}/blob/main/LICENSE`;
export const README_URL = `${REPOSITORY}#readme`;
/* Each stage has one rendered object (Cenini, ragson preset), shown on the rail and on the spine. */
export const stageImage = (id: string) => `/img/stages/stage-${id}.webp`;

export const STAGES: readonly { id: string; label: string; llm?: boolean }[] = [
	{ id: "documents", label: "Documents" },
	{ id: "index", label: "Chunk and index" },
	{ id: "enrich", label: "Query enrichment", llm: true },
	{ id: "retrieve", label: "Retrieve" },
	{ id: "rerank", label: "Rerank" },
	{ id: "answer", label: "Answer", llm: true },
	{ id: "judge", label: "Judge", llm: true },
	{ id: "audit", label: "Audit" },
	{ id: "verdict", label: "Verdict" },
];

/*
 * The sample experiment. Correct is the share of the 40 cases the judge marks right; latency is
 * the mean time per answer, split by stage; cost is the provider cost of the 40 answers.
 */
export const SAMPLE_CASES = 40;
export const SAMPLE_KNOWLEDGE_BASE = "finance-docs";

export interface SampleContender {
	name: string;
	correct: number;
	baseline?: true;
	cost: number;
	stages: readonly { stage: "retrieve" | "rerank" | "agent" | "answer"; seconds: number }[];
}

export const SAMPLE_CONTENDERS: readonly SampleContender[] = [
	{
		name: "Hybrid BM25 + rerank · top_k 10",
		correct: 86,
		cost: 0.21,
		stages: [
			{ stage: "retrieve", seconds: 0.05 },
			{ stage: "rerank", seconds: 0.19 },
			{ stage: "answer", seconds: 1.86 },
		],
	},
	{
		name: "Hybrid BM25 + rerank",
		correct: 81,
		baseline: true,
		cost: 0.18,
		stages: [
			{ stage: "retrieve", seconds: 0.05 },
			{ stage: "rerank", seconds: 0.16 },
			{ stage: "answer", seconds: 1.69 },
		],
	},
	{
		name: "Agentic",
		correct: 78,
		cost: 0.74,
		stages: [
			{ stage: "retrieve", seconds: 0.2 },
			{ stage: "agent", seconds: 2.1 },
			{ stage: "answer", seconds: 1.9 },
		],
	},
	{
		name: "Simple · index semantic",
		correct: 69,
		cost: 0.09,
		stages: [
			{ stage: "retrieve", seconds: 0.04 },
			{ stage: "answer", seconds: 1.16 },
		],
	},
];

export const LATENCY_STAGES = [
	{ stage: "retrieve", label: "Retrieve" },
	{ stage: "rerank", label: "Rerank" },
	{ stage: "agent", label: "Agent turns" },
	{ stage: "answer", label: "Answer" },
] as const;

export const totalSeconds = (contender: SampleContender) => contender.stages.reduce((sum, part) => sum + part.seconds, 0);
export const SLOWEST_SECONDS = Math.max(...SAMPLE_CONTENDERS.map(totalSeconds));
export const MOST_EXPENSIVE = Math.max(...SAMPLE_CONTENDERS.map((contender) => contender.cost));
export const SAMPLE_BASELINE = SAMPLE_CONTENDERS.find((contender) => contender.baseline) ?? SAMPLE_CONTENDERS[0];
export const SAMPLE_FASTEST = SAMPLE_CONTENDERS.reduce((best, contender) => (totalSeconds(contender) < totalSeconds(best) ? contender : best));
export const SAMPLE_CHEAPEST = SAMPLE_CONTENDERS.reduce((best, contender) => (contender.cost < best.cost ? contender : best));
export const formatSeconds = (seconds: number) => `${seconds.toFixed(1)} s`;
export const formatCost = (cost: number) => `$${cost.toFixed(2)}`;

/* Head to head: the share of the cases where the row contender beats the column one. 45% to 55% is even. */
export const HEAD_TO_HEAD: readonly (readonly (number | null)[])[] = [
	[null, 58, 63, 74],
	[42, null, 54, 71],
	[37, 46, null, 66],
	[26, 29, 34, null],
];
export const pairingOf = (share: number) => (share > 55 ? "win" : share < 45 ? "loss" : "even");

/* The scoreboard: the judge scores and the retrieval metrics of each contender, in contender order. A phone leaves out the extra ones. */
export const SCOREBOARD: readonly { group: string; label: string; values: readonly number[]; extra?: true }[] = [
	{ group: "Judge", label: "Correct", values: SAMPLE_CONTENDERS.map((contender) => contender.correct) },
	{ group: "Judge", label: "Complete", values: [82, 77, 79, 64], extra: true },
	{ group: "Judge", label: "Faithful", values: [94, 93, 88, 90], extra: true },
	{ group: "Retrieval", label: "Source recall", values: [91, 84, 87, 68] },
	{ group: "Retrieval", label: "MRR", values: [78, 76, 71, 54], extra: true },
];

/*
 * The answers of the run, by question number. MISSES holds the questions each contender got wrong, the
 * hardest first. Every view of the run and of its results counts from these.
 */
export const MISSES: readonly (readonly number[])[] = [
	[12, 6, 31, 37, 27, 9],
	[12, 6, 31, 19, 3, 15, 34, 9],
	[12, 6, 19, 37, 3, 27, 34, 39, 17],
	[12, 6, 31, 19, 37, 3, 27, 15, 34, 9, 22, 23],
];
export const isRight = (contender: number, question: number) => !MISSES[contender].includes(question);
export const rightCount = (contender: number) => SAMPLE_CASES - MISSES[contender].length;

export const CATEGORIES: readonly { label: string; count: number; hard: readonly number[] }[] = [
	{ label: "Several documents", count: 10, hard: [12, 6, 31, 19, 37, 3] },
	{ label: "Tables", count: 10, hard: [27, 15, 34, 23] },
	{ label: "Single fact", count: 12, hard: [9, 39] },
	{ label: "No answer in the documents", count: 8, hard: [22, 17] },
];

/* A failed case and its cause, as the audit names it. */
export const FAILED_CASE = {
	id: 23,
	contender: "Simple · index semantic",
	question: "Which vendors did the Lisbon office pay twice in Q3?",
	correct: 12,
	stage: "Retrieve",
	cause: "The expected source finance/invoices-q3.csv ranked #14, below top_k 5, so the answer model never read it.",
};

/* Some questions of the run in full, with the judge score of each contender. A right answer scores 50% or more. */
export const QUESTIONS: readonly { id: number; question: string; scores: readonly number[] }[] = [
	{ id: 12, question: "How did travel spend per person in Lisbon change from Q2 to Q3?", scores: [38, 31, 24, 9] },
	{ id: 6, question: "Which approvers signed expense reports for more than one office?", scores: [29, 22, 41, 12] },
	{ id: 31, question: "Which offices went over budget in Q3, and who approved it?", scores: [44, 27, 83, 15] },
	{ id: 19, question: "Which trips were approved before their receipts arrived?", scores: [88, 36, 33, 18] },
	{ id: 37, question: "Who replaced the finance lead that approved the Porto conference?", scores: [42, 71, 28, 11] },
	{ id: FAILED_CASE.id, question: FAILED_CASE.question, scores: [96, 93, 90, FAILED_CASE.correct] },
];

/* The passage of case 17 that the reranker drops: the fusion put it first, the reranker ninth. */
export const FAILED_PASSAGE = { file: "people/org-chart.md", rank: 9, score: 21 };

/* The vendors count once; the generic endpoints are connection types, not vendors. */
export const PROVIDER_VENDORS = PROVIDERS.filter((provider) => !provider.endpoint).length;

/*
 * Where an embedding model can come from: some provider types of the server catalog that serve embeddings,
 * each with ids of models it offers. The full count includes Local and the OpenAI-compatible endpoint.
 */
export const EMBEDDING_PROVIDER_COUNT = 17;
export const EMBEDDING_PROVIDERS: readonly { label: string; logo: LogoKey; note: string; models: readonly string[] }[] = [
	{
		label: "OpenRouter",
		logo: "openrouter",
		note: "One key for every embedding model that OpenRouter lists.",
		models: ["qwen/qwen3-embedding-8b", "openai/text-embedding-3-large", "google/gemini-embedding-001"],
	},
	{ label: "OpenAI", logo: "openai", note: "Shorter vectors are an option of the index.", models: ["text-embedding-3-small", "text-embedding-3-large"] },
	{
		label: "Cohere",
		logo: "cohere",
		note: "The same key also serves the Cohere rerankers.",
		models: ["embed-v4.0", "embed-multilingual-v3.0", "embed-english-v3.0"],
	},
	{ label: "Google AI Studio", logo: "gemini", note: "Vertex AI is a connection of its own.", models: ["gemini-embedding-2", "gemini-embedding-001"] },
	{ label: "Voyage AI", logo: "voyage", note: "The same key also serves the Voyage rerankers.", models: ["voyage-3-large", "voyage-3.5", "voyage-code-3"] },
	{ label: "Jina AI", logo: "jina", note: "The same key also serves the Jina rerankers.", models: ["jina-embeddings-v4", "jina-embeddings-v3"] },
	{ label: "Mistral", logo: "mistral", note: "One model for text and one for code.", models: ["mistral-embed", "codestral-embed"] },
	{ label: "AWS Bedrock", logo: "bedrock", note: "It uses the AWS account you already have.", models: ["amazon.titan-embed-text-v2:0"] },
	{ label: "Ollama", logo: "ollama", note: "Any embedding model you pulled into Ollama.", models: ["bge-m3", "nomic-embed-text"] },
	{
		label: "Local, no key",
		logo: "huggingFace",
		note: "Ragson downloads the model and runs it on your machine.",
		models: ["BAAI/bge-m3", "Qwen/Qwen3-Embedding-0.6B", "nomic-ai/nomic-embed-text-v1.5"],
	},
];

export const LOCAL_RERANKERS: readonly { label: string; logo: LogoKey }[] = [
	{ label: "BGE reranker v2 M3", logo: "baai" },
	{ label: "ms-marco MiniLM L-6 v2", logo: "huggingFace" },
	{ label: "mxbai-rerank base v1", logo: "huggingFace" },
];

/** Hosted rerankers of the provider catalog (Cohere, Voyage AI, Jina AI), billed by the provider. */
export const HOSTED_RERANKERS: readonly { label: string; logo: LogoKey }[] = [
	{ label: "Cohere rerank-v4.0-pro", logo: "cohere" },
	{ label: "Cohere rerank-v4.0-fast", logo: "cohere" },
	{ label: "Cohere rerank-v3.5", logo: "cohere" },
	{ label: "Voyage rerank-2.5", logo: "voyage" },
	{ label: "Voyage rerank-2.5-lite", logo: "voyage" },
	{ label: "Jina reranker v2 multilingual", logo: "jina" },
];

/*
 * Query enrichment: what each technique does to one sample question, as retrieval receives it.
 * Routing asks the shared decision model; the other techniques ask the enrichment model, which
 * falls back to the answer model. The step names are the trace steps of the server.
 */
export const ENRICHMENT_QUESTION = "What did the Lisbon office spend on travel in Q3, and who approved it?";

type EnrichmentOutput =
	| { kind: "folders"; folders: readonly { path: string; kept: boolean }[] }
	| { kind: "searches"; searches: readonly string[] }
	| { kind: "terms"; terms: readonly string[] }
	| { kind: "draft"; draft: string };

export const ENRICHMENT: readonly {
	id: string;
	label: string;
	detail: string;
	icon: IconName;
	model: "decision" | "enrichment";
	output: EnrichmentOutput;
}[] = [
	{
		id: "routing",
		label: "Routing",
		detail: "Sends the question to the root folders that can answer it.",
		icon: "route",
		model: "decision",
		output: {
			kind: "folders",
			folders: [
				{ path: "finance/", kept: true },
				{ path: "people/", kept: false },
				{ path: "legal/", kept: false },
				{ path: "engineering/", kept: false },
			],
		},
	},
	{
		id: "rewriting",
		label: "Rewriting",
		detail: "Rewrites the question in the words of your documents.",
		icon: "refresh",
		model: "enrichment",
		output: { kind: "searches", searches: ["Lisbon office Q3 travel expense report and approver"] },
	},
	{
		id: "decomposition",
		label: "Decomposition",
		detail: "Splits a question with two parts into two searches.",
		icon: "split",
		model: "enrichment",
		output: { kind: "searches", searches: ["Lisbon office travel spend in Q3", "Who approves travel expenses for the Lisbon office"] },
	},
	{
		id: "expansion",
		label: "Expansion",
		detail: "Adds the synonyms and related terms to the search.",
		icon: "plus",
		model: "enrichment",
		output: { kind: "terms", terms: ["travel expenses", "trip costs", "per diem", "expense report", "sign-off", "budget owner"] },
	},
	{
		id: "hypothetical_answer",
		label: "Hypothetical answer",
		detail: "Writes a draft answer and searches with it.",
		icon: "answer",
		model: "enrichment",
		output: {
			kind: "draft",
			draft: "In Q3 the Lisbon office spent its travel budget on client visits and two conferences. The regional finance lead approved each expense report.",
		},
	},
];

export const ENRICHMENT_MODELS = {
	decision: { role: "Decision model", name: "Jev" },
	enrichment: { role: "Enrichment model", name: "Gemini 3 Flash" },
} as const;

export const DETERMINISTIC_METRICS: readonly { name: string; detail: string }[] = [
	{ name: "Source recall", detail: "Expected sources that retrieval found" },
	{ name: "Hit rate@k", detail: "A right passage in the top k" },
	{ name: "Precision@k", detail: "Right passages among the top k" },
	{ name: "MRR", detail: "How high the first right passage ranks" },
	{ name: "nDCG", detail: "The whole ranking, weighted by position" },
	{ name: "ROUGE-L", detail: "Overlap with the expected answer" },
	{ name: "Unsupported figures", detail: "Numbers that no passage contains" },
	{ name: "Hallucinated characters", detail: "Text that a local LettuceDetect model flags" },
];

export const JUDGE_CRITERIA: readonly { name: string; detail: string }[] = [
	{ name: "Correctness", detail: "Does the answer match the expected answer?" },
	{ name: "Completeness", detail: "Does it cover every part of the expected answer?" },
	{ name: "Faithfulness", detail: "Does every claim come from the retrieved passages?" },
	{ name: "Relevance", detail: "Does it answer the question that was asked?" },
];

/* Case 17 of the sample, scored: the judge returns a probability for each criterion. */
export const SAMPLE_JUDGEMENT: readonly { name: string; value: number }[] = [
	{ name: "Correctness", value: 97 },
	{ name: "Completeness", value: 84 },
];
export const SAMPLE_METRICS: readonly { name: string; value: string }[] = [
	{ name: "Source recall", value: "100%" },
	{ name: "Hit rate@k", value: "100%" },
	{ name: "Precision@k", value: "40%" },
	{ name: "MRR", value: "50%" },
	{ name: "ROUGE-L", value: "62%" },
	{ name: "Hallucinated characters", value: "3%" },
	{ name: "nDCG", value: "81%" },
	{ name: "Unsupported figures", value: "0" },
];

/* The quick start of the README. */
export const INSTALL_COMMANDS = ["git clone https://github.com/i-have-a-noctule/ragson.git", "cd ragson", "cp .env.example .env", "docker compose up"];

export const INSTALL_OUTPUT = {
	0: ["Cloning into 'ragson'..."],
	3: ["Open this link to create the admin: http://localhost:8080/setup#token=..."],
};

export const ARCHITECTURES = [
	{ id: "simple", label: "Simple", stages: ["query", "index", "retrieve", "answer"] },
	{ id: "hybrid_bm25", label: "Hybrid BM25", stages: ["query", "index", "retrieve", "fuse", "answer"] },
	{ id: "hybrid_bm25_rerank", label: "Hybrid BM25 + rerank", stages: ["query", "index", "retrieve", "fuse", "rerank", "answer"] },
	{ id: "evidence_judge", label: "Evidence judge", stages: ["query", "index", "retrieve", "judge", "answer"] },
	{ id: "knowledge_graph", label: "Knowledge graph", stages: ["query", "index", "retrieve", "graph", "answer"] },
	{ id: "entity_graph", label: "Entity graph", stages: ["query", "index", "facts", "entities", "answer"] },
	{ id: "agentic", label: "Agentic", stages: ["query", "index", "agent", "answer"] },
];

/* Case 17 of the sample test set, answered by the baseline contender (no query enrichment). */
export const TRACE = [
	{ icon: "search", logo: "qdrant", title: "Vector search", detail: "20 candidates · cosine · Qdrant", time: "38 ms" },
	{ icon: "document", logo: "sqlite", title: "Lexical search", detail: "20 candidates · BM25 · SQLite FTS5", time: "9 ms" },
	{ icon: "merge", title: "Reciprocal rank fusion", detail: "31 unique passages", time: "1 ms" },
	{
		icon: "rank",
		logo: "baai",
		title: "Rerank · BGE reranker v2 M3",
		detail:
			'<span class="kept">#1 finance/lisbon-q3-expenses.md 94% kept</span> · <span class="kept">#2 finance/travel-approvals.md 88% kept</span> · <span class="dropped">#9 people/org-chart.md 21%</span> below the minimum score',
		time: "164 ms",
		html: true,
	},
	{
		icon: "answer",
		logo: "claude",
		llm: true,
		title: "Answer generation · Claude Haiku 5.5",
		detail: "5 passages in the prompt · 1,284 prompt tokens · cites [1] [2]",
		time: "1.9 s",
	},
	{ icon: "scale", logo: "jev", llm: true, title: "Judge · Jev", detail: "correct 97% · complete 84%", time: "0.2 s" },
];

// One request, the whole process: knowledge base, index, test set, experiment, then the result.
export const CHAT = [
	{
		who: "you",
		text: "Turn the PDFs in my inbox into a knowledge base, index it, write a test set and compare Hybrid BM25 + rerank with Agentic. Send me the results.",
	},
	{
		who: "agent",
		text: "Creating the knowledge base from the 24 files in your inbox.",
		tools: [
			["upload_documents", "files: 24"],
			["upload_documents", "action: publish"],
		],
	},
	{ who: "agent", text: "Building the index with recursive chunks and BGE-M3 embeddings.", tools: [["build_index", "chunker: recursive · embedding: BGE-M3"]] },
	{ who: "agent", text: "Writing a test set of 40 questions from the documents.", tools: [["create_testset", "source: generate · cases: 40"]] },
	{ who: "agent", text: "Running both contenders on the same 40 cases, with one judge for both.", tools: [["create_experiment", "contenders: 2 · cases: 40"]] },
	{ who: "agent", summary: true },
];

/* The startup banner of the server: the hat of ragson_server/startup_banner.py. */
export const BANNER_HAT = ["     ▗▄▟█████▄▄", "    ▗███████████▄", "    ▛▀▜██████████▖", "▟█▀█████▙▄▄▛▀▜███▌", "▝▘   ▝▀▜██████▄▄█▚▄▄", "         ▀▀▀███████▀"];
