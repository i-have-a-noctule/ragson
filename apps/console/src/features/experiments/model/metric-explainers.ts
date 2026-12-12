import { formatPercent, formatScore } from "@/shared/lib/format";
import {
	formatMetricValue,
	METRICS_OUTSIDE_THE_SCOREBOARD_ORDER,
	metricLabelOf,
} from "./metric-displays";
import {
	SAMPLE_DUEL_RECORD,
	SAMPLE_EXPECTED_RANKS,
	SAMPLE_EXPECTED_SOURCES,
	SAMPLE_JUDGE_PROBABILITIES,
	SAMPLE_RANKED_SOURCES,
	SAMPLE_RETRIEVAL,
	SAMPLE_ROUGE,
	winRateOf,
} from "./metric-explainer-sample";
import { SCOREBOARD_GROUPS } from "./scoreboard-columns";
import {
	EVEN_WIN_RATE_BAND,
	type PairingResult,
	pairingResultOf,
	QUALITY_MARGIN,
} from "./win-rate-matrix";

export type MetricSceneKey = "judge" | "retrieval" | "rouge" | "winner";

export interface MetricExplainer {
	/** The question the metric answers, in one sentence. */
	summary: string;
	howItWorks: readonly string[];
	formula: string;
	/** A worked example; its numbers come from the sample or are plain arithmetic. */
	example: string;
	goodFor: readonly string[];
	watchOutFor: readonly string[];
	needsTestset: boolean;
	scene: MetricSceneKey | null;
}

export const EVEN_WIN_RATE = 0.5;
const PERCENTAGE_POINTS = 100;
const WINNER_LABEL = "How we pick a winner";

export const percentagePointsOf = (fraction: number) =>
	Math.round(Math.abs(fraction) * PERCENTAGE_POINTS);

export const QUALITY_MARGIN_POINTS = percentagePointsOf(QUALITY_MARGIN);
export const EVEN_BAND_TEXT = `${formatPercent(EVEN_WIN_RATE - EVEN_WIN_RATE_BAND)} to ${formatPercent(EVEN_WIN_RATE + EVEN_WIN_RATE_BAND)}`;
const rankedCount = SAMPLE_RANKED_SOURCES.length;
const expectedCount = SAMPLE_EXPECTED_SOURCES.length;
const usefulCount = Math.round(SAMPLE_RETRIEVAL.precision * rankedCount);
const foundCount = Math.round(SAMPLE_RETRIEVAL.recall * expectedCount);
const firstExpectedRank = SAMPLE_EXPECTED_RANKS[0];

const sampleWinRate = winRateOf(SAMPLE_DUEL_RECORD);

export const PAIRING_RESULT_TEXT: Record<PairingResult, string> = {
	win: "a clear win",
	loss: "a clear loss",
	even: "even",
};

const JUDGE_WATCH_OUT = [
	"The judge is a model, so it can be wrong on a hard case",
	"Compare contenders judged by the same model only",
];

const EXPLAINERS = {
	correctness_probability: {
		summary: "Does the answer give the right answer to the question?",
		howItWorks: [
			"A second model, the judge, reads the question, the expected answer of the test set and the answer.",
			"It answers one question: does the answer give the main answer, without a wrong fact?",
			"The score is the probability that the judge says yes, so 0.9 is a confident yes and 0.5 is a guess.",
		],
		formula: "P(judge says yes: the answer is correct)",
		example: `The judge says yes with a probability of ${SAMPLE_JUDGE_PROBABILITIES.correctness_probability}: Correct is ${formatMetricValue("correctness_probability", SAMPLE_JUDGE_PROBABILITIES.correctness_probability)}.`,
		goodFor: [
			"The main quality score: the verdict and the duels read it",
			"Answers that use other words than the expected answer",
		],
		watchOutFor: [
			"A missing secondary fact does not lower it; Complete measures that",
			...JUDGE_WATCH_OUT,
		],
		needsTestset: true,
		scene: "judge",
	},
	answer_completeness: {
		summary: "Does the answer include every key fact of the expected answer?",
		howItWorks: [
			"The judge reads the question, the expected answer of the test set and the answer. A key fact is a fact that the question asks for; background details do not count.",
			"It answers one question: is every key fact of the expected answer in the answer?",
			"The score is the probability of yes.",
		],
		formula: "P(judge says yes: every key fact is present)",
		example: `The answer gives the amount but not the travel condition. The judge says yes with a probability of ${SAMPLE_JUDGE_PROBABILITIES.answer_completeness}: Complete is ${formatMetricValue("answer_completeness", SAMPLE_JUDGE_PROBABILITIES.answer_completeness)}.`,
		goodFor: [
			"Questions with more than one part",
			"Answers that are right but too short",
		],
		watchOutFor: [
			"A long answer can be complete and still wrong; read it with Correct",
			...JUDGE_WATCH_OUT,
		],
		needsTestset: true,
		scene: "judge",
	},
	context_faithfulness: {
		summary: "Do the retrieved passages support every claim of the answer?",
		howItWorks: [
			"The judge reads the answer and the passages that the model received.",
			"It answers one question: is every claim stated or directly implied by the passages?",
			"A refusal that says the passages do not cover the question counts as faithful.",
		],
		formula: "P(judge says yes: every claim is in the passages)",
		example: `Every claim of the answer is in a passage. The judge says yes with a probability of ${SAMPLE_JUDGE_PROBABILITIES.context_faithfulness}: Faithful is ${formatMetricValue("context_faithfulness", SAMPLE_JUDGE_PROBABILITIES.context_faithfulness)}.`,
		goodFor: [
			"Finding answers that the model made up",
			"Questions with no expected answer, because it needs none",
		],
		watchOutFor: [
			"A faithful answer can still be wrong if the passages are wrong",
			...JUDGE_WATCH_OUT,
		],
		needsTestset: false,
		scene: "judge",
	},
	question_relevance: {
		summary: "Does the answer respond to the question that was asked?",
		howItWorks: [
			"The judge reads the question and the answer.",
			"It answers one question: does the answer address what the question asks, without going off topic?",
			"The score is the probability of yes.",
		],
		formula: "P(judge says yes: the answer is on topic)",
		example: `The answer talks about the meal allowance and nothing else. The judge says yes with a probability of ${SAMPLE_JUDGE_PROBABILITIES.question_relevance}: Relevant is ${formatMetricValue("question_relevance", SAMPLE_JUDGE_PROBABILITIES.question_relevance)}.`,
		goodFor: [
			"Answers that drift to a near topic",
			"Questions with no expected answer, because it needs none",
		],
		watchOutFor: ["An answer can be relevant and wrong", ...JUDGE_WATCH_OUT],
		needsTestset: false,
		scene: "judge",
	},
	rouge_l_f1: {
		summary:
			"How many words does the answer share with the expected answer, in the same order?",
		howItWorks: [
			"Both texts become lists of words. The longest common sequence is the longest list of words that both texts have in the same order, with gaps allowed.",
			"Precision is that length divided by the words of the answer: how much of the answer is on target.",
			"Recall is that length divided by the words of the expected answer: how much of the target the answer covers.",
			"F1 is the harmonic mean of the two, so one low side pulls the score down.",
		],
		formula:
			"F1 = 2 × precision × recall ÷ (precision + recall), with precision = shared ÷ answer words and recall = shared ÷ expected words",
		example: `${SAMPLE_ROUGE.commonLength} words are shared in order. Precision is ${formatScore(SAMPLE_ROUGE.precision)}, recall is ${formatScore(SAMPLE_ROUGE.recall)}, so ROUGE-L is ${formatMetricValue("rouge_l_f1", SAMPLE_ROUGE.f1)}.`,
		goodFor: [
			"Short factual answers with a fixed wording",
			"A cheap check that needs no model",
		],
		watchOutFor: [
			"A right answer in other words scores low",
			"A wrong answer that copies the expected wording scores high",
		],
		needsTestset: true,
		scene: "rouge",
	},
	token_recall: {
		summary:
			"How many content words of the expected answer appear in the answer?",
		howItWorks: [
			"Both texts lose their stop words, such as the, is and of. What stays are the content words.",
			"The score is the share of distinct content words of the expected answer that the answer also has.",
			"Word order does not count.",
		],
		formula:
			"expected content words found in the answer ÷ expected content words",
		example:
			"The expected answer has 8 content words and the answer has 6 of them: Token recall is 75%.",
		goodFor: [
			"Checking that key terms and numbers reach the answer",
			"A cheap check that needs no model",
		],
		watchOutFor: [
			"Synonyms count as missing",
			"A long answer finds more words by chance",
		],
		needsTestset: true,
		scene: null,
	},
	sentence_support: {
		summary:
			"How much of each answer sentence comes from the retrieved passages?",
		howItWorks: [
			"Each answer sentence becomes a list of content words. Sentences with fewer than three content words are skipped.",
			"The support of a sentence is the share of its content words that appear in the passages.",
			"The score is the mean support of the sentences. Citations are removed first.",
		],
		formula:
			"mean over sentences of (words found in the passages ÷ sentence words)",
		example:
			"Four sentences with a support of 1.0, 0.8, 0.6 and 1.0 give a Sentence support of 85%.",
		goodFor: [
			"A cheap grounding check that needs no model and no test set",
			"Finding sentences that the passages do not back",
		],
		watchOutFor: [
			"An answer in a different language than the passages gets no score",
			"A sentence can reuse the words of a passage and still change its meaning",
		],
		needsTestset: false,
		scene: null,
	},
	hit_rate_at_k: {
		summary: "Did at least one expected source reach the model?",
		howItWorks: [
			"The test set names the sources that hold the answer: the expected sources.",
			"The search sends k sources to the model, in rank order.",
			"The score is 1 when at least one expected source is among them, else 0. The mean over the questions is the share of hits.",
		],
		formula: "1 if any expected source is among the k sources sent, else 0",
		example: `The source at rank ${firstExpectedRank} is expected, so Hit@k is ${formatMetricValue("hit_rate_at_k", SAMPLE_RETRIEVAL.hitRate)} for this question.`,
		goodFor: [
			"A floor: without a hit, a right answer is luck",
			"Comparing search settings quickly",
		],
		watchOutFor: [
			"One hit out of many needed sources still scores 1",
			"It ignores the rank of the hit",
		],
		needsTestset: true,
		scene: "retrieval",
	},
	precision_at_k: {
		summary: "Of the sources the search sent, how many were useful?",
		howItWorks: [
			"The search sends k sources to the model.",
			"Precision counts how many of them are expected sources, and divides by k.",
			"A low precision means noise: the model reads text that does not help, which costs tokens and can confuse it.",
		],
		formula: "expected sources among the k sent ÷ k",
		example: `${usefulCount} of the ${rankedCount} sources sent are expected: Precision@k is ${formatMetricValue("precision_at_k", SAMPLE_RETRIEVAL.precision)}.`,
		goodFor: [
			"Tuning k and the minimum score of a passage",
			"Seeing the cost of noise in the context",
		],
		watchOutFor: [
			"A small k raises precision but can lose needed sources; read it with Source recall",
			"A question with one expected source can never pass 1 ÷ k",
		],
		needsTestset: true,
		scene: "retrieval",
	},
	source_recall: {
		summary: "Of the sources the answer needed, how many did the search find?",
		howItWorks: [
			"The test set names the expected sources.",
			"Source recall counts how many of them the search sent, and divides by the number of expected sources.",
			"A missing source can make a complete answer impossible.",
		],
		formula: "expected sources found ÷ expected sources",
		example: `${foundCount} of the ${expectedCount} expected sources came back: Source recall is ${formatMetricValue("source_recall", SAMPLE_RETRIEVAL.recall)}.`,
		goodFor: [
			"Questions that need facts from more than one document",
			"Tuning k, chunking and query enrichment",
		],
		watchOutFor: [
			"A large k raises recall but adds noise; read it with Precision@k",
			"It ignores the rank of each source",
		],
		needsTestset: true,
		scene: "retrieval",
	},
	mean_reciprocal_rank: {
		summary: "How high does the first expected source sit in the ranking?",
		howItWorks: [
			"Find the first expected source in the ranked list.",
			"The score is 1 divided by its rank: rank 1 gives 1, rank 2 gives 0.5, rank 4 gives 0.25.",
			"No expected source gives 0. The mean over the questions is the MRR.",
		],
		formula: "1 ÷ rank of the first expected source",
		example: `The first expected source is at rank ${firstExpectedRank}: MRR is 1 ÷ ${firstExpectedRank} = ${formatMetricValue("mean_reciprocal_rank", SAMPLE_RETRIEVAL.reciprocalRank)}.`,
		goodFor: [
			"Comparing rerankers and fusion settings",
			"Pipelines that read only the top passages",
		],
		watchOutFor: [
			"It sees the first expected source only",
			"A move from rank 1 to 2 costs as much as a move from rank 2 to infinity",
		],
		needsTestset: true,
		scene: "retrieval",
	},
	normalized_discounted_cumulative_gain: {
		summary: "Are all the expected sources found, and how near the top?",
		howItWorks: [
			"Each expected source in the ranking adds a gain. A lower rank adds less: the gain at rank r is 1 ÷ log2(r + 1).",
			"The sum of the gains is divided by the best possible sum: the expected sources at the top ranks.",
			"So 1 means a perfect order, and the score falls for a missing source or a low rank.",
		],
		formula:
			"Σ 1 ÷ log2(rank + 1) over the expected sources ÷ the same sum for the best order",
		example: `The expected sources sit at ranks ${SAMPLE_EXPECTED_RANKS.join(" and ")}, and one is missing: nDCG is ${formatMetricValue("normalized_discounted_cumulative_gain", SAMPLE_RETRIEVAL.normalizedGain)}.`,
		goodFor: [
			"One score for both what was found and where",
			"Questions that need several sources",
		],
		watchOutFor: [
			"It is harder to read than recall or MRR; look at both when it moves",
			"Every expected source counts the same",
		],
		needsTestset: true,
		scene: "retrieval",
	},
	gate_pass_rate: {
		summary: "How many answers passed every grounding check?",
		howItWorks: [
			"Each answer goes through three checks. No unsupported figures: every number and name is in the question or the passages.",
			"The hallucination detector flags no more than the allowed share of characters.",
			"A confident answer needs passages that are near the question. An answer passes when no check fails.",
		],
		formula: "answers that pass every check ÷ answers",
		example: "17 of 20 answers pass every check: Passed checks is 85%.",
		goodFor: [
			"A quality floor when the test set has no expected answers",
			"The score of the duels when no judge is configured",
		],
		watchOutFor: [
			"A passed answer can still be wrong; the checks look for made-up content only",
		],
		needsTestset: false,
		scene: null,
	},
	unsupported_figure_count: {
		summary: "How many numbers and names in the answer come from nowhere?",
		howItWorks: [
			"The answer gives its figures: numbers, times, identifiers and proper names.",
			"A figure that is in neither the question nor the passages is unsupported.",
			"The score is their count; lower is better.",
		],
		formula:
			"figures in the answer that are not in the question or the passages",
		example:
			"The answer says 45 euros and 2023, and the passages say 45 euros only: 1 unsupported figure.",
		goodFor: [
			"Finding made-up amounts, dates and names",
			"A cheap check that needs no model and no test set",
		],
		watchOutFor: [
			"A figure that the model computed, such as a total, counts as unsupported",
		],
		needsTestset: false,
		scene: null,
	},
	hallucinated_character_fraction: {
		summary: "How much of the answer text does the detector flag as made up?",
		howItWorks: [
			"A small detector model reads the passages and the answer.",
			"It marks the spans of the answer that the passages do not support.",
			"The score is the share of answer characters inside those spans; lower is better.",
		],
		formula: "flagged answer characters ÷ answer characters",
		example:
			"The detector flags 30 of 600 answer characters: Hallucinated is 5%.",
		goodFor: [
			"Seeing which part of an answer is not grounded",
			"Answers with no expected answer",
		],
		watchOutFor: ["The detector is a model and can flag a correct paraphrase"],
		needsTestset: false,
		scene: null,
	},
	latency_ms: {
		summary: "How long does the pipeline take to answer?",
		howItWorks: [
			"Each answer records its time from the question to the last word, judge excluded.",
			"Latency is the mean over the answers. Latency p90 is the time that nine answers in ten stay within.",
			"The Latency tab splits the time by stage.",
		],
		formula:
			"mean of the answer times; p90 = the time that 90% of the answers stay within",
		example:
			"Answers that take 2.1 s, 2.4 s and 4.5 s have a mean Latency of 3.0 s.",
		goodFor: [
			"Comparing the price in time of a better answer",
			"The default tie-break of the duels",
		],
		watchOutFor: [
			"The mean hides slow outliers; read p90 too",
			"Provider load changes it between runs",
		],
		needsTestset: false,
		scene: null,
	},
	total_tokens: {
		summary: "How many tokens does the pipeline spend on one answer?",
		howItWorks: [
			"Each model call reports its prompt tokens and its completion tokens.",
			"The pipeline adds them over every call of one answer, judge excluded.",
			"The score is the mean over the answers.",
		],
		formula: "mean of (prompt tokens + completion tokens) per answer",
		example: "1,800 prompt tokens and 200 completion tokens make 2,000 tokens.",
		goodFor: [
			"Comparing pipelines on any provider, before prices change",
			"Seeing the cost of a larger k or of query enrichment",
		],
		watchOutFor: [
			"Tokens of different models have different prices; read Cost too",
		],
		needsTestset: false,
		scene: null,
	},
	cost_usd: {
		summary: "How much does one answer cost?",
		howItWorks: [
			"The provider prices each model call of the pipeline. Cached prompt tokens use the cached price.",
			"The pipeline adds the prices over one answer, judge excluded.",
			"The score is the mean over the answers.",
		],
		formula: "mean of the provider price of every pipeline call per answer",
		example: "2,000 tokens at $1 per million tokens cost $0.002.",
		goodFor: [
			"The price axis of the price of quality chart",
			"The cost tie-break of the duels",
		],
		watchOutFor: [
			"A provider that reports no price shows Not reported",
			"Local models cost nothing here but use your hardware",
		],
		needsTestset: false,
		scene: null,
	},
	citations_outside_context_count: {
		summary: "How many cited sources were not among the retrieved passages?",
		howItWorks: [
			"The answer cites sources by their path.",
			"A cited path that is not among the passages the model received is outside the context.",
			"The score is their count; lower is better.",
		],
		formula: "cited paths not among the retrieved paths",
		example:
			"The answer cites 3 paths and 1 was not retrieved: 1 citation outside context.",
		goodFor: ["Finding invented citations"],
		watchOutFor: ["An answer with no citations always scores 0"],
		needsTestset: false,
		scene: null,
	},
	question_context_similarity: {
		summary: "How near is the best passage to the question?",
		howItWorks: [
			"The question and each passage become embedding vectors.",
			"The score is the highest cosine similarity between the question and a passage.",
			"A low value means the search found nothing close to the question.",
		],
		formula: "max over passages of cosine(question, passage)",
		example: "The closest passage has a similarity of 0.820 with the question.",
		goodFor: [
			"Finding questions that the knowledge base does not cover",
			"Explaining a refusal",
		],
		watchOutFor: ["Similar words do not mean a passage holds the answer"],
		needsTestset: false,
		scene: null,
	},
	over_refusal: {
		summary: "Did the model refuse although the passages were relevant?",
		howItWorks: [
			"The answer is a refusal when it says it cannot answer.",
			"The refusal is an over-refusal when the best passage is at or above the similarity threshold.",
			"The score is 1 for an over-refusal and 0 otherwise. The mean is the share of over-refusals.",
		],
		formula:
			"1 if the answer refuses and question-context similarity ≥ threshold, else 0",
		example:
			"The answer refuses, but a passage has a similarity above the threshold: Over-refusal is 1.000.",
		goodFor: ["Prompts or models that refuse too much"],
		watchOutFor: [
			"A relevant passage can still miss the answer, so a refusal can be right",
		],
		needsTestset: false,
		scene: null,
	},
	cross_strategy_agreement: {
		summary: "Do the other contenders give the same figures for this question?",
		howItWorks: [
			"Each answer gives its figures: numbers, times, identifiers.",
			"For each other contender, the overlap is the shared figures divided by all the figures of the two answers.",
			"The score is the mean overlap. It needs three contenders or more.",
		],
		formula: "mean over the other answers of |shared figures| ÷ |all figures|",
		example:
			"Against one answer the overlap is 1 of 2 figures (0.5), against another 2 of 2 (1.0): Agreement with others is 0.750.",
		goodFor: ["Finding the odd answer when there is no expected answer"],
		watchOutFor: ["The contenders can agree on the same wrong figure"],
		needsTestset: false,
		scene: null,
	},
	tool_call_count: {
		summary: "How many tools did the agent call?",
		howItWorks: [
			"The agentic architecture calls tools: search, read a concept, follow links and more.",
			"The score is the number of tool calls in the trace of one answer.",
		],
		formula: "tool calls in the trace",
		example: "The agent searches twice and reads one concept: 3 tool calls.",
		goodFor: ["Seeing why an agentic answer is slow or costly"],
		watchOutFor: ["Only the agentic architecture reports it"],
		needsTestset: false,
		scene: null,
	},
	duplicate_search_count: {
		summary: "How many times did the agent repeat a search?",
		howItWorks: [
			"Each search query of the agent becomes its set of content words.",
			"A search with the same set as an earlier search is a duplicate.",
		],
		formula: "searches whose content words equal an earlier search",
		example:
			"The agent searches meal allowance, then allowance meal: 1 duplicate search.",
		goodFor: ["Finding an agent that loops"],
		watchOutFor: ["Only the agentic architecture reports it"],
		needsTestset: false,
		scene: null,
	},
	evidence_path_score: {
		summary: "Did the agent read the sources it cites?",
		howItWorks: [
			"The answer cites sources by their path.",
			"The score is the share of cited paths that the agent opened with its read concept tool.",
		],
		formula: "cited paths the agent read ÷ cited paths",
		example:
			"The answer cites 4 paths and the agent read 3: Evidence path is 0.750.",
		goodFor: ["Checking that an agentic answer cites what it read"],
		watchOutFor: [
			"Only the agentic architecture reports it",
			"An answer with no citations gets no score",
		],
		needsTestset: false,
		scene: null,
	},
	winner: {
		summary: "How does the experiment decide which contender is better?",
		howItWorks: [
			`Two contenders meet on every case of the test set. When their Correct scores differ by ${QUALITY_MARGIN_POINTS} points or more, the higher score wins the case.`,
			"When the gap is smaller, the tie-break decides: the faster answer by default, or the cheaper one. A case that the judge could not score is not judged.",
			"The win rate is the share of judged cases that a contender wins; an even case counts as half.",
			`A win rate from ${EVEN_BAND_TEXT} is even. Only a clear win is violet.`,
		],
		formula: `win rate = (wins + ½ × even cases) ÷ judged cases; even from ${EVEN_BAND_TEXT}`,
		example: `${SAMPLE_DUEL_RECORD.wins} wins, ${SAMPLE_DUEL_RECORD.even} even cases and ${SAMPLE_DUEL_RECORD.losses} losses give a win rate of ${formatPercent(sampleWinRate)}: ${PAIRING_RESULT_TEXT[pairingResultOf(sampleWinRate)]}.`,
		goodFor: [
			"Comparing two contenders case by case, not only on the mean",
			"Ignoring differences that are smaller than the judge can see",
		],
		watchOutFor: [
			"A small test set gives a noisy win rate",
			"Without a judge, the duels use Passed checks instead of Correct",
		],
		needsTestset: true,
		scene: "winner",
	},
} satisfies Record<string, MetricExplainer>;

export type ExplainedTopic = keyof typeof EXPLAINERS;

export const METRIC_EXPLAINERS: Readonly<
	Record<ExplainedTopic, MetricExplainer>
> = EXPLAINERS;

export interface ExplainedTopicGroup {
	id: string;
	label: string;
	topics: readonly ExplainedTopic[];
}

const DEFAULT_TOPIC: ExplainedTopic = "correctness_probability";

export const isExplainedTopic = (value: string): value is ExplainedTopic =>
	Object.hasOwn(METRIC_EXPLAINERS, value);

const explainedTopicsOf = (metrics: readonly string[]) => [
	...new Set(metrics.filter(isExplainedTopic)),
];

export const EXPLAINED_TOPIC_GROUPS: readonly ExplainedTopicGroup[] = [
	...SCOREBOARD_GROUPS.map((group) => ({
		id: group.id,
		label: group.label,
		topics: explainedTopicsOf(
			group.columns.map((scoreColumn) => scoreColumn.metric),
		),
	})),
	{
		id: "other",
		label: "Other signals",
		topics: explainedTopicsOf(METRICS_OUTSIDE_THE_SCOREBOARD_ORDER),
	},
	{ id: "verdict", label: "Verdict", topics: ["winner"] },
];

export const EXPLAINED_TOPIC_ORDER: readonly ExplainedTopic[] =
	EXPLAINED_TOPIC_GROUPS.flatMap((group) => group.topics);

export const explainedTopicOf = (value: string | undefined): ExplainedTopic =>
	value !== undefined && isExplainedTopic(value) ? value : DEFAULT_TOPIC;

export const labelOfTopic = (topic: ExplainedTopic) =>
	topic === "winner" ? WINNER_LABEL : metricLabelOf(topic);
