import {
	type Metric,
	type MetricInput,
	type MetricRun,
	type MetricScore,
	type MetricScorer,
	type MetricStage,
	SAMPLE_ANSWERS,
	SAMPLE_EXPECTED_ANSWER,
	SAMPLE_EXPECTED_SOURCES,
	type SampleAnswerId,
	sampleInputs,
} from "@/features/evaluators";
import {
	METRIC_CATALOG,
	type MetricCatalogRow,
	type MetricSource,
} from "./metric-catalog";
import { formatMetricValue } from "./metric-displays";
import {
	hitRateAtK,
	normalizedDiscountedCumulativeGain,
	precisionAtK,
	rankedSourcesOf,
	reciprocalRank,
	rougeL,
	sourceRecall,
} from "./metric-explainer-sample";

const SCORER_OF_SOURCE: Record<MetricSource, MetricScorer> = {
	Judge: "judge",
	Code: "formula",
	Embeddings: "small_model",
	"Local model": "small_model",
};

/** The metrics of each step of the pipeline, the most relevant first. */
const METRICS_OF_STAGE: Record<MetricStage, readonly string[]> = {
	answer: [
		"correctness_probability",
		"answer_completeness",
		"question_relevance",
		"token_recall",
		"rouge_l_f1",
		"over_refusal",
		"cross_strategy_agreement",
	],
	grounding: [
		"context_faithfulness",
		"hallucinated_character_fraction",
		"unsupported_figure_count",
		"gate_pass_rate",
		"sentence_support",
		"citations_outside_context_count",
	],
	retrieval: [
		"source_recall",
		"hit_rate_at_k",
		"mean_reciprocal_rank",
		"precision_at_k",
		"normalized_discounted_cumulative_gain",
		"question_context_similarity",
	],
	agent: ["tool_call_count", "duplicate_search_count", "evidence_path_score"],
	cost: ["latency_ms", "cost_usd", "total_tokens"],
};

const STAGES: readonly MetricStage[] = [
	"answer",
	"grounding",
	"retrieval",
	"agent",
	"cost",
];

/** What a judge metric asks, and what is wrong when it scores low. Its prompt holds the exact rules. */
const JUDGE_FACTS: Record<string, { question: string; bad: string }> = {
	correctness_probability: {
		question: "Is the answer right?",
		bad: "The answer has a wrong fact, or it gives no answer when there is one.",
	},
	answer_completeness: {
		question: "Does it say everything?",
		bad: "A key fact of the expected answer is missing.",
	},
	context_faithfulness: {
		question: "Do the passages support it?",
		bad: "The answer says something that the passages do not.",
	},
	question_relevance: {
		question: "Does it stay on the question?",
		bad: "The answer talks about something else.",
	},
};

/** The cost in the words of the table; every judge metric shares one call. */
const COST_OF_SOURCE: Record<MetricSource, string> = {
	Judge: `1 AI call for ${Object.keys(JUDGE_FACTS).length} metrics`,
	Code: "Free",
	Embeddings: "2 small AI calls per answer",
	"Local model": "Free, runs on your server",
};

const runOf = (stage: MetricStage, source: MetricSource): MetricRun => {
	if (stage === "agent") return "agentic";
	return source === "Code" ? "always" : "by_default";
};

/** What Evals says about one measured metric, with the score that each sample answer gets. */
interface MetricFacts {
	question: string;
	reads: readonly MetricInput[];
	better?: Metric["better"];
	bad: string;
	good: string;
	scores: Record<SampleAnswerId, MetricScore>;
}

const SAMPLE_IDS: readonly SampleAnswerId[] = ["good", "weak"];
const expectedCount = SAMPLE_EXPECTED_SOURCES.length;

const score = (value: number, reason: string): MetricScore => ({
	value,
	reason,
});

const share = (count: number, total: number, reason: string): MetricScore => ({
	value: count / total,
	reason,
});

/** Scores the sources of each sample answer with the formula that the server uses. */
function sourceScores(
	formula: (
		ranked: readonly string[],
		expected: readonly string[],
	) => number | null,
	reasonOf: (expectedRanks: readonly number[], sentCount: number) => string,
): MetricFacts["scores"] {
	const scoreOf = (sampleId: SampleAnswerId) => {
		const { rankedSources } = SAMPLE_ANSWERS[sampleId];
		const expectedRanks = rankedSourcesOf(
			rankedSources,
			SAMPLE_EXPECTED_SOURCES,
		)
			.filter((source) => source.isExpected)
			.map((source) => source.rank);
		return score(
			formula(rankedSources, SAMPLE_EXPECTED_SOURCES) ?? 0,
			reasonOf(expectedRanks, rankedSources.length),
		);
	};
	return { good: scoreOf("good"), weak: scoreOf("weak") };
}

function wordOrderScore(sampleId: SampleAnswerId): MetricScore {
	const rouge = rougeL(SAMPLE_ANSWERS[sampleId].answer, SAMPLE_EXPECTED_ANSWER);
	return score(
		rouge?.f1 ?? 0,
		`${rouge?.commonLength ?? 0} words are the same and in the same order`,
	);
}

const NO_EXPECTED_SOURCE = "None of the expected sources is there";
const MADE_UP_TEXT = "60 euros";

const METRIC_FACTS: Record<string, MetricFacts> = {
	rouge_l_f1: {
		question: "Is it worded the same way?",
		reads: ["answer", "expected_answer"],
		bad: "The words or their order are different. A right answer in other words also scores low.",
		good: "The text is almost the same as the expected answer.",
		scores: { good: wordOrderScore("good"), weak: wordOrderScore("weak") },
	},
	token_recall: {
		question: "Does it use the expected words?",
		reads: ["answer", "expected_answer"],
		bad: "Few key words of the expected answer are there.",
		good: "Almost all key words of the expected answer are there.",
		scores: {
			good: share(6, 8, "6 of the 8 key words are there"),
			weak: share(2, 8, "2 of the 8 key words are there"),
		},
	},
	sentence_support: {
		question: "Do its words come from the passages?",
		reads: ["answer", "passages"],
		bad: "The sentences share few words with the passages.",
		good: "The sentences use the words of the passages.",
		scores: {
			good: share(8, 8, "All 8 key words of the answer are in the passage"),
			weak: share(0, 5, "None of its 5 key words is in the passage"),
		},
	},
	hit_rate_at_k: {
		question: "Did it find at least one useful source?",
		reads: ["ranked_sources", "expected_sources"],
		bad: "Often, no useful source reaches the model.",
		good: "A useful source almost always reaches the model.",
		scores: sourceScores(hitRateAtK, ([firstRank]) =>
			firstRank === undefined
				? NO_EXPECTED_SOURCE
				: "At least one expected source is there",
		),
	},
	precision_at_k: {
		question: "How much of what it found was useful?",
		reads: ["ranked_sources", "expected_sources"],
		bad: "Most of the sources that it found are noise.",
		good: "Most of the sources that it found are useful.",
		scores: sourceScores(
			precisionAtK,
			(expectedRanks, sentCount) =>
				`${expectedRanks.length} of the ${sentCount} sources are expected`,
		),
	},
	source_recall: {
		question: "Did it find all it needed?",
		reads: ["ranked_sources", "expected_sources"],
		bad: "The search missed sources that hold the answer.",
		good: "The search found every source that holds the answer.",
		scores: sourceScores(
			sourceRecall,
			(expectedRanks) =>
				`It found ${expectedRanks.length} of the ${expectedCount} expected sources`,
		),
	},
	mean_reciprocal_rank: {
		question: "Is the first useful source near the top?",
		reads: ["ranked_sources", "expected_sources"],
		bad: "The useful source is far down the list.",
		good: "The useful source comes first.",
		scores: sourceScores(reciprocalRank, ([firstRank]) =>
			firstRank === undefined
				? NO_EXPECTED_SOURCE
				: `The first expected source is in place ${firstRank}`,
		),
	},
	normalized_discounted_cumulative_gain: {
		question: "Are all useful sources near the top?",
		reads: ["ranked_sources", "expected_sources"],
		bad: "Useful sources are missing or far down the list.",
		good: "All useful sources are at the top.",
		scores: sourceScores(normalizedDiscountedCumulativeGain, (expectedRanks) =>
			expectedRanks.length === 0
				? NO_EXPECTED_SOURCE
				: `The expected sources are in places ${expectedRanks.join(" and ")}, not at the top`,
		),
	},
	gate_pass_rate: {
		question: "Does it pass every safety check?",
		reads: ["question", "answer", "passages"],
		bad: "Many answers fail a check for made-up content.",
		good: "Every answer passes all the checks.",
		scores: {
			good: score(1, "It passes every check"),
			weak: score(0, `No passage says ${MADE_UP_TEXT}, so one check fails`),
		},
	},
	unsupported_figure_count: {
		question: "Are there numbers from nowhere?",
		reads: ["question", "answer", "passages"],
		better: "lower",
		bad: "The answer has numbers or names that no passage has.",
		good: "Every number and name is in a passage.",
		scores: {
			good: score(0, "The passage has the number 45"),
			weak: score(1, "The number 60 is in no passage"),
		},
	},
	hallucinated_character_fraction: {
		question: "How much text looks made up?",
		reads: ["question", "answer", "passages"],
		better: "lower",
		bad: "The detector marks a large part of the answer.",
		good: "The detector marks nothing.",
		scores: {
			good: score(0, "The detector marks nothing"),
			weak: share(
				MADE_UP_TEXT.length,
				SAMPLE_ANSWERS.weak.answer.length,
				`The detector marks "${MADE_UP_TEXT}"`,
			),
		},
	},
	latency_ms: {
		question: "How long do I wait?",
		reads: ["usage"],
		better: "lower",
		bad: "People wait a long time for an answer.",
		good: "The answer comes fast.",
		scores: {
			good: score(2400, "From the question to the last word"),
			weak: score(4100, "From the question to the last word"),
		},
	},
	total_tokens: {
		question: "How much text does the AI process?",
		reads: ["usage"],
		better: "lower",
		bad: "The AI reads and writes a lot for one answer.",
		good: "The AI reads and writes little for one answer.",
		scores: {
			good: score(3120, "All the text that the AI read and wrote"),
			weak: score(5480, "All the text that the AI read and wrote"),
		},
	},
	cost_usd: {
		question: "What does one answer cost?",
		reads: ["usage"],
		better: "lower",
		bad: "Each answer costs more.",
		good: "Each answer costs less.",
		scores: {
			good: score(0.0021, "Every model call of the answer, without the judge"),
			weak: score(0.0037, "Every model call of the answer, without the judge"),
		},
	},
	citations_outside_context_count: {
		question: "Does it cite something it never read?",
		reads: ["cited_answer", "ranked_sources"],
		better: "lower",
		bad: "The answer names a source that the search did not send.",
		good: "Every source that the answer names was sent to it.",
		scores: {
			good: score(0, "The source that it names is in the list"),
			weak: score(1, "The source that it names is not in the list"),
		},
	},
	question_context_similarity: {
		question: "Is what it found near the question?",
		reads: ["question", "passages"],
		bad: "The passages talk about something else.",
		good: "The passages talk about the same subject.",
		scores: {
			good: score(0.82, "Both talk about the meal allowance"),
			weak: score(0.44, "Both talk about a trip, but not about meals"),
		},
	},
	over_refusal: {
		question: "Did it refuse for no reason?",
		reads: ["question", "answer", "passages"],
		better: "lower",
		bad: "The AI refuses, but the passages had the answer.",
		good: "The AI refuses only when the passages do not help.",
		scores: {
			good: score(0, "It gives an answer, so it did not refuse"),
			weak: score(0, "It is wrong, but it did not refuse"),
		},
	},
	cross_strategy_agreement: {
		question: "Do the other contenders say the same?",
		reads: ["answer", "other_answers"],
		bad: "The other contenders give other numbers.",
		good: "The other contenders give the same numbers.",
		scores: {
			good: share(2, 3, "2 of the 3 others give the same number"),
			weak: share(0, 3, "None of the 3 others gives this number"),
		},
	},
	tool_call_count: {
		question: "How many tools did the agent use?",
		reads: ["steps"],
		better: "lower",
		bad: "The agent needs many steps for one answer.",
		good: "The agent needs few steps for one answer.",
		scores: {
			good: score(2, "One search and one opened source"),
			weak: score(4, "Four searches"),
		},
	},
	duplicate_search_count: {
		question: "Did the agent repeat a search?",
		reads: ["steps"],
		better: "lower",
		bad: "The agent searches for the same thing again.",
		good: "Each search looks for something new.",
		scores: {
			good: score(0, "It searched only once"),
			weak: score(1, "One search repeats the words of another"),
		},
	},
	evidence_path_score: {
		question: "Did the agent open what it cites?",
		reads: ["cited_answer", "steps"],
		bad: "The agent cites sources that it never opened.",
		good: "The agent opened every source that it cites.",
		scores: {
			good: share(1, 1, "It opened the source that it cites"),
			weak: share(0, 1, "It never opened the source that it cites"),
		},
	},
};

const MEASURED_ROWS = new Map(METRIC_CATALOG.map((row) => [row.metric, row]));

function metricOfRow(stage: MetricStage, row: MetricCatalogRow): Metric[] {
	const base = {
		id: row.metric,
		label: row.label,
		stage,
		scorer: SCORER_OF_SOURCE[row.source],
		cost: COST_OF_SOURCE[row.source],
		runs: runOf(stage, row.source),
	};
	const judgeFacts = JUDGE_FACTS[row.metric];
	if (judgeFacts)
		return [
			{
				...base,
				question: judgeFacts.question,
				badMeaning: judgeFacts.bad,
				better: "higher",
				measurement: null,
			},
		];
	const facts = METRIC_FACTS[row.metric];
	if (!facts) return [];
	const [good, weak] = SAMPLE_IDS.map((sampleId) => ({
		inputs: sampleInputs(facts.reads, sampleId),
		score: facts.scores[sampleId],
	}));
	return [
		{
			...base,
			question: facts.question,
			badMeaning: facts.bad,
			better: facts.better ?? "higher",
			measurement: {
				goodMeaning: facts.good,
				examples: { good, weak },
				formatValue: (value) => formatMetricValue(row.metric, value),
			},
		},
	];
}

/** The metrics that Ragson measures by itself, for the Evals screen: the judge, the formulas and the small models. */
export const MEASURED_METRICS: readonly Metric[] = STAGES.flatMap((stage) =>
	METRICS_OF_STAGE[stage].flatMap((metric) => {
		const row = MEASURED_ROWS.get(metric);
		return row ? metricOfRow(stage, row) : [];
	}),
);
