import { customMetricLoop, type Metric } from "@/features/evaluators";
import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import {
	type ExplainedTopic,
	isExplainedTopic,
	labelOfTopic,
	METRIC_EXPLAINERS,
} from "../model/metric-explainers";
import type { ScoreboardColumn } from "../model/scoreboard-columns";

type LoadScene = ConceptLoop["loadScene"];
type LatencyStatistic = "mean" | "p50" | "p90" | "p99";

const quality = () => import("./metric-loop-scenes-quality");
const grounding = () => import("./metric-loop-scenes-grounding");
const run = () => import("./metric-loop-scenes-run");
const verdict = () => import("./verdict-loop-scenes");
const plan = () => import("./plan-loop-scenes");

const latencyLoaderOf =
	(statistic: LatencyStatistic): LoadScene =>
	() =>
		run().then((scenes) => scenes.latencyLoops[statistic]);

const METRIC_SCENE_LOADERS: Readonly<Record<ExplainedTopic, LoadScene>> = {
	correctness_probability: () =>
		quality().then((scenes) => scenes.judgeLoops.correctness_probability),
	answer_completeness: () =>
		quality().then((scenes) => scenes.judgeLoops.answer_completeness),
	context_faithfulness: () =>
		quality().then((scenes) => scenes.judgeLoops.context_faithfulness),
	question_relevance: () =>
		quality().then((scenes) => scenes.judgeLoops.question_relevance),
	rouge_l_f1: () => quality().then((scenes) => scenes.rougeLoop),
	token_recall: () => quality().then((scenes) => scenes.tokenRecallLoop),
	sentence_support: () =>
		quality().then((scenes) => scenes.sentenceSupportLoop),
	hit_rate_at_k: () =>
		quality().then((scenes) => scenes.retrievalLoops.hit_rate_at_k),
	precision_at_k: () =>
		quality().then((scenes) => scenes.retrievalLoops.precision_at_k),
	source_recall: () =>
		quality().then((scenes) => scenes.retrievalLoops.source_recall),
	mean_reciprocal_rank: () =>
		quality().then((scenes) => scenes.retrievalLoops.mean_reciprocal_rank),
	normalized_discounted_cumulative_gain: () =>
		quality().then(
			(scenes) => scenes.retrievalLoops.normalized_discounted_cumulative_gain,
		),
	gate_pass_rate: () => grounding().then((scenes) => scenes.passedChecksLoop),
	unsupported_figure_count: () =>
		grounding().then((scenes) => scenes.unsupportedFiguresLoop),
	hallucinated_character_fraction: () =>
		grounding().then((scenes) => scenes.hallucinatedLoop),
	latency_ms: latencyLoaderOf("mean"),
	total_tokens: () => run().then((scenes) => scenes.tokensLoop),
	cost_usd: () => run().then((scenes) => scenes.costLoop),
	citations_outside_context_count: () =>
		grounding().then((scenes) => scenes.citationsOutsideLoop),
	question_context_similarity: () =>
		grounding().then((scenes) => scenes.contextSimilarityLoop),
	over_refusal: () => grounding().then((scenes) => scenes.overRefusalLoop),
	cross_strategy_agreement: () =>
		grounding().then((scenes) => scenes.agreementLoop),
	tool_call_count: () => run().then((scenes) => scenes.toolCallsLoop),
	duplicate_search_count: () =>
		run().then((scenes) => scenes.duplicateSearchesLoop),
	evidence_path_score: () => run().then((scenes) => scenes.evidencePathLoop),
	winner: () => verdict().then((scenes) => scenes.winnerLoop),
};

export const metricTopicLoop = (topic: ExplainedTopic): ConceptLoop => ({
	name: labelOfTopic(topic),
	question: METRIC_EXPLAINERS[topic].summary,
	loadScene: METRIC_SCENE_LOADERS[topic],
});

/** The loop of a row on Evals: a metric written as a prompt plays the loop of a custom metric. */
export const loopOfMetric = ({ id, label, better }: Metric): ConceptLoop =>
	isExplainedTopic(id)
		? metricTopicLoop(id)
		: { ...customMetricLoop, name: label, better };

export const LATENCY_LOOPS: Readonly<Record<LatencyStatistic, ConceptLoop>> = {
	mean: {
		name: "Mean",
		question: "How long does an answer take on average?",
		better: "lower",
		loadScene: latencyLoaderOf("mean"),
	},
	p50: {
		name: "p50",
		question: "How long does the middle answer take?",
		better: "lower",
		loadScene: latencyLoaderOf("p50"),
	},
	p90: {
		name: "p90",
		question: "Within what time do nine answers in ten finish?",
		better: "lower",
		loadScene: latencyLoaderOf("p90"),
	},
	p99: {
		name: "p99",
		question: "How long do the very slowest answers take?",
		better: "lower",
		loadScene: latencyLoaderOf("p99"),
	},
};

/** The loop of one Scoreboard column: a metric of Ragson, its slow tail, or a metric of the user. */
export function columnLoopOf(column: ScoreboardColumn): ConceptLoop {
	const { label: name, direction: better } = column;
	if (column.statistic === "percentile_90")
		return { ...LATENCY_LOOPS.p90, name };
	return isExplainedTopic(column.metric)
		? { ...metricTopicLoop(column.metric), name, better }
		: { ...customMetricLoop, name, better };
}

export const SWEEP_LOOP: ConceptLoop = {
	name: "Sweep",
	question: "What does one setting change when all the others stay the same?",
	loadScene: () => plan().then((scenes) => scenes.sweepLoop),
};

export const PARALLEL_RUNS_LOOP: ConceptLoop = {
	name: "Parallel runs",
	question: "How many answers does the experiment work on at the same time?",
	loadScene: () => plan().then((scenes) => scenes.parallelRunsLoop),
};
