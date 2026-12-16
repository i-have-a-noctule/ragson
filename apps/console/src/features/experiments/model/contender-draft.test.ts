import { expect, test } from "vitest";
import type {
	ParameterSpec,
	StrategyName,
	StrategyParameterCatalog,
} from "@/features/strategies";
import {
	type ContenderDraft as ContenderDraftForTest,
	changedSettingCount,
	contenderName,
	contenderParameterErrors,
	contenderTitle,
	duplicatedContender,
	modelKeyOf,
	movedToFront,
	newContender,
	nextContenderId,
	readSweepValues,
	requestedEnrichment,
	startingContenders,
	sweepableParameters,
	sweepContenders,
	toolCallingProblem,
	withAnswerApproach,
	withDefaults,
	withEnrichment,
	withoutApproach,
	withParameter,
	withSavedApproach,
	withShownParameter,
	withStrategy,
} from "./contender-draft";
import { WHOLE_INDEX } from "./contender-scope";
import { readExperimentRequest } from "./experiment-requests";
import type { ExperimentDraft } from "./experiment-types";
import { NO_ENRICHMENT, withTechnique } from "./query-enrichment-draft";
import { SCORE_EVERYTHING } from "./scoring-switches";

const spec = (overrides: Partial<ParameterSpec>): ParameterSpec => ({
	name: "top_k",
	title: "Top k",
	description: "",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 50,
	exclusive_minimum: null,
	at_least_parameter: null,
	recommended_range: "3-8",
	sources: [],
	options: [],
	...overrides,
});

const topK = spec({});
const candidates = spec({
	name: "retriever_candidate_count",
	title: "Candidate count",
	default: 20,
	at_least_parameter: "top_k",
});
const hybrid: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	parameters: [topK, candidates],
	available: true,
	unavailable_reason: null,
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	pipeline: [],
};
const simple: StrategyParameterCatalog = {
	strategy: "simple",
	parameters: [topK],
	available: true,
	unavailable_reason: null,
	label: "Simple",
	short_label: "Simple",
	description: "",
	pipeline: [],
};

test("new contenders take the next free id and the saved values that differ", () => {
	const first = newContender([], "hybrid_bm25", hybrid, {
		top_k: 5,
		retriever_candidate_count: 30,
	});
	expect(first).toEqual({
		contenderId: "contender-1",
		name: null,
		strategy: "hybrid_bm25",
		indexId: "default",
		parameters: { retriever_candidate_count: 30 },
		enrichment: {},
		languageModel: null,
		enrichmentModel: null,
		embeddingModel: null,
		routingModel: null,
		rerankDecisionModel: null,
		vectorStore: null,
		answerApproach: null,
		scope: WHOLE_INDEX,
	});
	const copy = duplicatedContender([first], first);
	expect(copy.contenderId).toBe("contender-2");
	expect(nextContenderId([copy])).toBe("contender-3");
});

test("a value back at its default leaves the changed list", () => {
	const contender = newContender([], "hybrid_bm25", hybrid);
	const changed = withParameter(contender, topK, 8);
	expect(changed.parameters).toEqual({ top_k: 8 });
	expect(changedSettingCount(changed)).toBe(1);
	expect(withParameter(changed, topK, 5).parameters).toEqual({});
	expect(
		changedSettingCount({
			...changed,
			indexId: "semantic",
			languageModel: null,
		}),
	).toBe(2);
	expect(
		changedSettingCount({
			...changed,
			indexId: "semantic",
			embeddingModel: { connection_id: "local", model: "bge-m3" },
		}),
	).toBe(2);
	expect(withDefaults({ ...changed, indexId: "semantic" })).toEqual(contender);
});

test("a new architecture keeps the index and drops the old parameters", () => {
	const contender = {
		...withParameter(newContender([], "hybrid_bm25", hybrid), topK, 8),
		indexId: "semantic",
	};
	const switched = withStrategy(contender, "simple", simple);
	expect(switched).toMatchObject({
		strategy: "simple",
		indexId: "semantic",
		parameters: {},
	});
	expect(withStrategy(contender, "hybrid_bm25", hybrid)).toBe(contender);
});

test("the name shows the first changed value, and the count holds the others", () => {
	const contender = {
		...withParameter(newContender([], "hybrid_bm25", hybrid), topK, 8),
		languageModel: { connection_id: "openai", model: "gpt-4.1" },
	};
	expect(contenderName(contender, hybrid)).toBe("Hybrid BM25 · Top k 8");
	expect(changedSettingCount(contender)).toBe(2);
});

test("a changed index reads by its label in the name, not by its id", () => {
	const contender = {
		...newContender([], "simple", simple),
		indexId: "semantic-p95-buffer1-max2000-contextual",
	};
	expect(contenderName(contender, simple)).toBe(
		"Simple · Semantic p95 · Contextual",
	);
});

test("an index in another vector store adds the store to the name and the request", () => {
	const inQdrant = newContender([], "simple", simple);
	const inPgvector = {
		...newContender([inQdrant], "simple", simple),
		vectorStore: { connectionId: "env:pgvector", name: "pgvector local" },
	};
	expect(contenderName(inQdrant, simple)).toBe("Simple");
	expect(contenderName(inPgvector, simple)).toBe("Simple · pgvector local");
	expect(changedSettingCount(inPgvector)).toBe(1);
	expect(withDefaults(inPgvector).vectorStore).toBeNull();
	const read = readExperimentRequest(
		draft({ contenders: [inQdrant, inPgvector] }),
		[simple],
	);
	expect(
		read.ok &&
			read.request.contenders.map(
				(contender) => contender.vector_store_connection_id,
			),
	).toEqual([undefined, "env:pgvector"]);
});

test("a candidate pool smaller than the answer passages is an error", () => {
	const contender = withParameter(
		newContender([], "hybrid_bm25", hybrid),
		candidates,
		4,
	);
	expect(contenderParameterErrors(contender, hybrid)).toEqual({
		retriever_candidate_count: "Must be at least top k (5).",
	});
});

const draft = (overrides: Partial<ExperimentDraft> = {}): ExperimentDraft => ({
	name: " Hybrid sweep ",
	knowledgeBaseId: "docs",
	testsetId: "support",
	contenders: [
		newContender([], "hybrid_bm25", hybrid),
		{
			...withParameter(newContender([], "hybrid_bm25", hybrid), topK, 8),
			contenderId: "contender-2",
			embeddingModel: { connection_id: "local", model: " bge-m3 " },
		},
	],
	unavailableStrategies: new Map(),
	providers: {},
	maxConcurrentRuns: null,
	providerMaxAttempts: null,
	evaluators: [],
	scoring: SCORE_EVERYTHING,
	...overrides,
});

test("the request sends each contender with only its changes", () => {
	expect(readExperimentRequest(draft(), [hybrid])).toEqual({
		ok: true,
		request: {
			name: "Hybrid sweep",
			testset_id: "support",
			knowledge_base_id: "docs",
			contenders: [
				{
					contender_id: "contender-1",
					name: "Hybrid BM25",
					strategy: "hybrid_bm25",
					index_id: "default",
					parameters: {},
					query_enrichment: {},
					providers: {},
				},
				{
					contender_id: "contender-2",
					name: "Hybrid BM25 · Top k 8",
					strategy: "hybrid_bm25",
					index_id: "default",
					parameters: { hybrid_bm25: { top_k: 8 } },
					query_enrichment: {},
					providers: { embedding: { connection_id: "local", model: "bge-m3" } },
				},
			],
			providers: {},
			baseline_contender_id: "contender-1",
			scoring: SCORE_EVERYTHING,
		},
	});
});

test("the request sends parallel runs only when they differ from the default", () => {
	const withOverride = readExperimentRequest(draft({ maxConcurrentRuns: 3 }), [
		hybrid,
	]);
	const withDefault = readExperimentRequest(draft(), [hybrid]);

	expect(withOverride.ok && withOverride.request.max_concurrent_runs).toBe(3);
	expect(withDefault.ok && "max_concurrent_runs" in withDefault.request).toBe(
		false,
	);
});

test("the request sends the attempts per model call only when they differ", () => {
	const withOverride = readExperimentRequest(
		draft({ providerMaxAttempts: 1 }),
		[hybrid],
	);
	const withDefault = readExperimentRequest(draft(), [hybrid]);

	expect(withOverride.ok && withOverride.request.provider_max_attempts).toBe(1);
	expect(withDefault.ok && "provider_max_attempts" in withDefault.request).toBe(
		false,
	);
});

test("the request names the first blocking problem", () => {
	expect(readExperimentRequest(draft({ name: " " }), [hybrid])).toEqual({
		ok: false,
		message: "Name the experiment first.",
	});
	expect(readExperimentRequest(draft({ contenders: [] }), [hybrid])).toEqual({
		ok: false,
		message: "Add at least one contender.",
	});
	expect(
		readExperimentRequest(
			draft({ unavailableStrategies: new Map([["hybrid_bm25", "No BM25."]]) }),
			[hybrid],
		),
	).toEqual({
		ok: false,
		message: "Contender 1: Hybrid BM25 is unavailable. No BM25.",
	});
	const unfinishedModel = draft();
	unfinishedModel.contenders[0] = {
		...unfinishedModel.contenders[0],
		languageModel: { connection_id: "openai", model: "" },
	};
	expect(readExperimentRequest(unfinishedModel, [hybrid])).toMatchObject({
		ok: false,
		message: expect.stringMatching(/^Contender 1: Pick a model/),
	});
});

test("a new experiment opens with the asked or the common available architectures", () => {
	const all = [
		"simple",
		"hybrid_bm25",
		"hybrid_bm25_rerank",
		"agentic",
	] as const;
	const make = (
		contenders: readonly ContenderDraftForTest[],
		strategy: StrategyName,
	) => newContender(contenders, strategy, undefined);
	const strategiesOf = (contenders: readonly ContenderDraftForTest[]) =>
		contenders.map((contender) => contender.strategy);
	expect(
		strategiesOf(startingContenders("agentic", () => true, all, make)),
	).toEqual(["agentic"]);
	expect(
		strategiesOf(
			startingContenders(
				null,
				(strategy) => strategy !== "hybrid_bm25",
				all,
				make,
			),
		),
	).toEqual(["simple"]);
	expect(strategiesOf(startingContenders(null, () => true, all, make))).toEqual(
		["simple", "hybrid_bm25"],
	);
	const onlyAgentic = startingContenders(
		"simple",
		(strategy) => strategy === "agentic",
		all,
		make,
	);
	expect(onlyAgentic.map((contender) => contender.contenderId)).toEqual([
		"contender-1",
	]);
	expect(strategiesOf(onlyAgentic)).toEqual(["agentic"]);
});

test("a choice saves its option in the contender and in the request", () => {
	const answerStyle = spec({
		name: "answer_generator",
		title: "Answer style",
		type: "choice",
		default: "single_prompt",
		minimum: null,
		maximum: null,
		options: [
			{ value: "single_prompt", label: "Single prompt", description: "" },
			{ value: "cite_first", label: "Cite first", description: "" },
		],
	});
	const simpleWithStyle = { ...simple, parameters: [topK, answerStyle] };
	const contender = withParameter(
		newContender([], "simple", simpleWithStyle),
		answerStyle,
		"cite_first",
	);

	expect(contender.parameters).toEqual({ answer_generator: "cite_first" });
	expect(contenderName(contender, simpleWithStyle)).toBe(
		"Simple · Answer style Cite first",
	);
	const requestRead = readExperimentRequest(
		draft({ contenders: [contender] }),
		[simpleWithStyle],
	);
	expect(
		requestRead.ok && requestRead.request.contenders[0]?.parameters,
	).toEqual({ simple: { answer_generator: "cite_first" } });
	expect(
		withParameter(contender, answerStyle, "single_prompt").parameters,
	).toEqual({});
});

const agentic: StrategyParameterCatalog = {
	...simple,
	strategy: "agentic",
	label: "Agentic",
	enrichment_techniques: ["rewriting"],
};

test("a new architecture keeps only the query techniques it supports", () => {
	const enriched: ContenderDraftForTest = {
		...newContender([], "simple", simple),
		enrichment: { routing: {}, rewriting: { keep_original_query: true } },
	};

	expect(withStrategy(enriched, "agentic", agentic).enrichment).toEqual({
		rewriting: { keep_original_query: true },
	});
});

test("the name lists the query techniques in order and each one counts as a change", () => {
	const enriched: ContenderDraftForTest = {
		...newContender([], "simple", simple),
		enrichment: { rewriting: {}, routing: { maximum_folders: 3 } },
	};

	expect(contenderName(enriched, simple)).toBe("Simple + Route + Rewrite");
	expect(changedSettingCount(enriched)).toBe(3);
	expect(withDefaults(enriched).enrichment).toEqual({});
});

test("the request sends the enabled techniques with their changed settings and model", () => {
	const contender: ContenderDraftForTest = {
		...newContender([], "hybrid_bm25", hybrid),
		enrichment: { expansion: { maximum_terms: 6 } },
		enrichmentModel: { connection_id: "openai", model: "gpt-5-mini" },
	};
	const read = readExperimentRequest(draft({ contenders: [contender] }), [
		hybrid,
	]);

	expect(read.ok && read.request.contenders[0].query_enrichment).toEqual({
		expansion: { maximum_terms: 6 },
	});
	expect(read.ok && read.request.contenders[0].providers).toEqual({
		enrichment_llm: { connection_id: "openai", model: "gpt-5-mini" },
	});
});

test("the enrichment model goes back to shared once no technique calls it", () => {
	const enriched: ContenderDraftForTest = {
		...newContender([], "simple", simple),
		enrichment: { rewriting: {}, routing: {} },
		enrichmentModel: { connection_id: "openai", model: "gpt-5-mini" },
	};

	expect(withEnrichment(enriched, { expansion: {} }).enrichmentModel).toEqual({
		connection_id: "openai",
		model: "gpt-5-mini",
	});
	expect(withEnrichment(enriched, { routing: {} }).enrichmentModel).toBeNull();
});

test("a typed name wins over the generated one, and a blank name falls back", () => {
	const contender = newContender([], "simple", undefined);
	expect(contenderTitle({ ...contender, name: "  Fast one " }, undefined)).toBe(
		"Fast one",
	);
	expect(contenderTitle({ ...contender, name: " " }, undefined)).toBe(
		contenderName(contender, undefined),
	);
});

test("making a contender the baseline moves it to the front", () => {
	const first = newContender([], "simple", undefined);
	const second = newContender([first], "hybrid_bm25", undefined);
	const third = newContender([first, second], "agentic", undefined);
	expect(
		movedToFront([first, second, third], 2).map((item) => item.strategy),
	).toEqual(["agentic", "simple", "hybrid_bm25"]);
	expect(movedToFront([first, second], 0)).toEqual([first, second]);
});

const passagesPerAnswer = spec({
	name: "top_k",
	title: "Passages per answer",
	type: "integer",
	default: 5,
	minimum: 1,
	maximum: 50,
});

test("sweep values are numbers inside the setting bounds", () => {
	expect(readSweepValues("4, 8,16, 8", passagesPerAnswer)).toEqual({
		ok: true,
		values: [4, 8, 16],
	});
	expect(readSweepValues("", passagesPerAnswer)).toEqual({
		ok: false,
		message: "Type at least one value.",
	});
	expect(readSweepValues("4, 2.5", passagesPerAnswer).ok).toBe(false);
	expect(readSweepValues("0", passagesPerAnswer).ok).toBe(false);
	expect(readSweepValues("80", passagesPerAnswer).ok).toBe(false);
});

test("a sweep adds one copy of the base contender per value", () => {
	const base = newContender([], "simple", undefined);
	const added = sweepContenders([base], base, passagesPerAnswer, [4, 5, 8]);
	expect(added.map((contender) => contender.contenderId)).toEqual([
		"contender-2",
		"contender-3",
		"contender-4",
	]);
	expect(added.map((contender) => contender.parameters)).toEqual([
		{ top_k: 4 },
		{},
		{ top_k: 8 },
	]);
});

const contextDelivery = spec({
	name: "context_delivery",
	title: "Context",
	type: "choice",
	default: "inject",
	options: [
		{ value: "inject", label: "Inject passages", description: "" },
		{ value: "search_tool", label: "Search tool", description: "" },
	],
});
const maxSearches = spec({
	name: "max_searches",
	title: "Max searches",
	default: 3,
	shown_when: { parameter: "context_delivery", equals: "search_tool" },
});
const toolSimple: StrategyParameterCatalog = {
	...simple,
	parameters: [topK, contextDelivery, maxSearches],
};

test("switching back to injected passages drops the max searches from the request", () => {
	const toolMode = withShownParameter(
		withShownParameter(
			newContender([], "simple", toolSimple),
			contextDelivery,
			"search_tool",
			toolSimple,
		),
		maxSearches,
		5,
		toolSimple,
	);
	const injected = withShownParameter(
		toolMode,
		contextDelivery,
		"inject",
		toolSimple,
	);

	expect(toolMode.parameters).toEqual({
		context_delivery: "search_tool",
		max_searches: 5,
	});
	expect(changedSettingCount(toolMode)).toBe(2);
	expect(injected.parameters).toEqual({});
	expect(changedSettingCount(injected)).toBe(0);
});

test("an agentic contender with a model that can not call tools blocks the start", () => {
	const ownModel = { connection_id: "local", model: "llama-3" };
	const agenticContender = {
		...newContender([], "agentic", agentic),
		languageModel: ownModel,
	};

	expect(
		toolCallingProblem(agenticContender, new Set([modelKeyOf(ownModel)])),
	).toBe("llama-3 can not call tools. Pick another model.");
	expect(toolCallingProblem(agenticContender, new Set())).toBeNull();
});

test("a search tool contender with a model that can not call tools blocks the start", () => {
	const ownModel = { connection_id: "local", model: "llama-3" };
	const toolContender = {
		...withShownParameter(
			newContender([], "simple", toolSimple),
			contextDelivery,
			"search_tool",
			toolSimple,
		),
		languageModel: ownModel,
	};
	const modelsWithoutTools = new Set([modelKeyOf(ownModel)]);

	expect(toolCallingProblem(toolContender, modelsWithoutTools)).toBe(
		"llama-3 can not call tools. Pick another model, or inject the passages.",
	);
	expect(
		toolCallingProblem(
			{ ...toolContender, parameters: {} },
			modelsWithoutTools,
		),
	).toBeNull();
	expect(
		readExperimentRequest(
			draft({ contenders: [toolContender] }),
			[toolSimple],
			modelsWithoutTools,
		),
	).toEqual({
		ok: false,
		message:
			"Contender 1: llama-3 can not call tools. Pick another model, or inject the passages.",
	});
});

test("a search tool contender sends no query enrichment", () => {
	const rewriting = withTechnique(NO_ENRICHMENT, "rewriting", true);
	const injected = withEnrichment(
		newContender([], "simple", toolSimple),
		rewriting,
	);
	const searchTool = withShownParameter(
		injected,
		contextDelivery,
		"search_tool",
		toolSimple,
	);

	expect(requestedEnrichment(injected)).toEqual(rewriting);
	expect(requestedEnrichment(searchTool)).toEqual(NO_ENRICHMENT);
	const read = readExperimentRequest(draft({ contenders: [searchTool] }), [
		toolSimple,
	]);
	expect(read.ok && read.request.contenders[0]?.query_enrichment).toEqual(
		NO_ENRICHMENT,
	);
});

test("an approach other than Direct is named and sent as a choice", () => {
	const quoteFirst = {
		...newContender([], "simple", simple),
		answerApproach: {
			source: "built_in" as const,
			approachId: "quote_first",
			name: "Quote first",
		},
	};

	expect(contenderName(quoteFirst, simple)).toBe("Simple · Quote first");
	expect(changedSettingCount(quoteFirst)).toBe(1);
	const read = readExperimentRequest(draft({ contenders: [quoteFirst] }), [
		simple,
	]);
	expect(read.ok && read.request.contenders[0]?.answer_approach).toEqual({
		source: "built_in",
		approach_id: "quote_first",
	});
	const direct = readExperimentRequest(
		draft({ contenders: [newContender([], "simple", simple)] }),
		[simple],
	);
	expect(direct.ok && "answer_approach" in direct.request.contenders[0]).toBe(
		false,
	);
});

test("a sweep never offers a setting its condition hides", () => {
	const injected = newContender([], "simple", toolSimple);
	const toolMode = withShownParameter(
		injected,
		contextDelivery,
		"search_tool",
		toolSimple,
	);

	expect(
		sweepableParameters(toolSimple, injected.parameters).map(
			(spec) => spec.name,
		),
	).toEqual(["top_k"]);
	expect(
		sweepableParameters(toolSimple, toolMode.parameters).map(
			(spec) => spec.name,
		),
	).toEqual(["top_k", "max_searches"]);
});

test("the request sends the chosen evaluators and leaves out an empty list", () => {
	const concise = { source: "built_in" as const, evaluator_id: "concise" };
	const withEvaluator = readExperimentRequest(
		draft({ evaluators: [concise] }),
		[hybrid],
	);
	const without = readExperimentRequest(draft(), [hybrid]);

	expect(withEvaluator.ok && withEvaluator.request.evaluators).toEqual([
		concise,
	]);
	expect(without.ok && "evaluators" in without.request).toBe(false);
});

test("the request sends the scoring switches", () => {
	const scoring = { ...SCORE_EVERYTHING, judge: false };
	const judgeOff = readExperimentRequest(draft({ scoring }), [hybrid]);

	expect(judgeOff.ok && judgeOff.request.scoring).toEqual(scoring);
});

test("an approach names its contender, follows a rename and leaves when it is deleted", () => {
	const legalTone = {
		prompt_id: "prm_1",
		source: "saved" as const,
		name: "Legal tone",
		description: "",
		text: "Answer like a contract clerk.",
		updated_at: null,
	};
	const contender = newContender([], "hybrid_bm25", hybrid);
	const chosen = withAnswerApproach(contender, legalTone);
	const renamed = withSavedApproach(chosen, { ...legalTone, name: "Clerk" });

	expect(chosen.answerApproach?.name).toBe("Legal tone");
	expect(renamed.answerApproach?.name).toBe("Clerk");
	expect(withSavedApproach(contender, legalTone)).toBe(contender);
	expect(withoutApproach(renamed, "prm_1").answerApproach).toBeNull();
	expect(withoutApproach(renamed, "prm_2")).toBe(renamed);
	expect(
		withAnswerApproach(chosen, { ...legalTone, prompt_id: "direct" })
			.answerApproach,
	).toBeNull();
});

test("a scope with no other change names the contender and counts as changed", () => {
	const scoped = {
		...newContender([], "simple", undefined),
		scope: { ...WHOLE_INDEX, excludeStale: true },
	};
	expect(contenderName(scoped, undefined)).toBe("simple · Fresh only");
	expect(changedSettingCount(scoped)).toBe(1);
});

test("only a contender with a scope sends a concept filter", () => {
	const whole = newContender([], "simple", simple);
	const scoped = {
		...newContender([whole], "simple", simple),
		scope: { ...WHOLE_INDEX, rootFolders: ["policies"] },
	};
	const read = readExperimentRequest(draft({ contenders: [whole, scoped] }), [
		simple,
	]);
	expect(
		read.ok &&
			read.request.contenders.map(
				(contender) => contender.concept_filter?.root_folders,
			),
	).toEqual([undefined, ["policies"]]);
});

test("a stage model is dropped once its stage stops running", () => {
	const routed = {
		...newContender([], "simple", simple),
		enrichment: { routing: {} },
		routingModel: { connection_id: "openrouter", model: "jev-mini" },
	};
	expect(withEnrichment(routed, NO_ENRICHMENT).routingModel).toBeNull();
	expect(withEnrichment(routed, routed.enrichment).routingModel).toEqual(
		routed.routingModel,
	);
});

test("0 is the off value of a list depth, any other value needs the floor", () => {
	const depth = spec({
		name: "vector_candidate_count",
		title: "Vector candidates",
		default: 0,
		minimum: 0,
		at_least_parameter: "top_k",
	});
	const catalog = { ...simple, parameters: [topK, depth] };
	const off = newContender([], "simple", catalog);
	const tooShallow = withParameter(off, depth, 2);
	expect(contenderParameterErrors(off, catalog)).toEqual({});
	expect(contenderParameterErrors(tooShallow, catalog)).toEqual({
		vector_candidate_count: "Must be 0 or at least top k (5).",
	});
});
