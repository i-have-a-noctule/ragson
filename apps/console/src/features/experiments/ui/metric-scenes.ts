import type { LegendItem } from "@/shared/ui/explainer/ExplainerPlayer";
import type { ExplainerSceneEntry } from "@/shared/ui/explainer/explainer-drawing";
import type { JudgeCriterion } from "../model/metric-explainer-sample";
import type { ExplainedTopic } from "../model/metric-explainers";
import {
	duplicateSearchesScene,
	evidencePathScene,
	toolCallsScene,
} from "./metric-scene-agent";
import {
	hallucinatedScene,
	passedChecksScene,
	unsupportedFiguresScene,
} from "./metric-scene-checks";
import { customMetricScene } from "./metric-scene-custom";
import { judgeScene } from "./metric-scene-judge";
import { type RetrievalTopic, retrievalScene } from "./metric-scene-retrieval";
import { rougeScene } from "./metric-scene-rouge";
import {
	agreementScene,
	citationsOutsideScene,
	contextSimilarityScene,
	overRefusalScene,
} from "./metric-scene-sources";
import { costScene, latencyScene, tokensScene } from "./metric-scene-spend";
import { winnerScene } from "./metric-scene-winner";
import { sentenceSupportScene, tokenRecallScene } from "./metric-scene-words";

export interface MetricSceneEntry extends ExplainerSceneEntry {
	/** What on the stage is an example. */
	note: string;
}

const MADE_UP: LegendItem = {
	label: "Made up or stopped by a check",
	color: "var(--status-error)",
};

export const METRIC_LEGEND: readonly LegendItem[] = [
	{ label: "The question and model calls", color: "var(--accent-brand)" },
	{ label: "Retrieved and expected sources", color: "var(--accent-diagram)" },
	{ label: "The answer", color: "var(--accent-action)" },
	MADE_UP,
	{ label: "The score", color: "var(--text-strong)" },
];

const HANDBOOK =
	"One question on the Acme Corp handbook, scored with the same formula as the server.";
const AGENT_RUN = "One example run of a Just grep contender.";

const judge = (criterion: JudgeCriterion): MetricSceneEntry => ({
	scene: judgeScene(criterion),
	approach: "Judge model",
	note: "One example question on a travel policy. The judge probabilities are illustrative.",
});
const retrieval = (topic: RetrievalTopic): MetricSceneEntry => ({
	scene: retrievalScene(topic),
	approach: "Ranked list",
	note: "One example question on a travel policy, scored with the same formula as the server.",
});

/** The step by step scene of every topic. A new scene function restarts the player, so each is built once. */
export const METRIC_SCENES: Readonly<Record<ExplainedTopic, MetricSceneEntry>> =
	{
		correctness_probability: judge("correctness_probability"),
		answer_completeness: judge("answer_completeness"),
		context_faithfulness: judge("context_faithfulness"),
		question_relevance: judge("question_relevance"),
		rouge_l_f1: {
			scene: rougeScene,
			approach: "Word overlap",
			note: "One example answer on a travel policy, scored with the same formula as the server.",
		},
		token_recall: {
			scene: tokenRecallScene,
			approach: "Word match",
			note: HANDBOOK,
		},
		sentence_support: {
			scene: sentenceSupportScene,
			approach: "Word match",
			note: HANDBOOK,
		},
		hit_rate_at_k: retrieval("hit_rate_at_k"),
		precision_at_k: retrieval("precision_at_k"),
		source_recall: retrieval("source_recall"),
		mean_reciprocal_rank: retrieval("mean_reciprocal_rank"),
		normalized_discounted_cumulative_gain: retrieval(
			"normalized_discounted_cumulative_gain",
		),
		gate_pass_rate: {
			scene: passedChecksScene,
			approach: "Three checks",
			note: "Twenty example answers and the default limits of the server.",
		},
		unsupported_figure_count: {
			scene: unsupportedFiguresScene,
			approach: "Figure check",
			note: HANDBOOK,
		},
		hallucinated_character_fraction: {
			scene: hallucinatedScene,
			approach: "Detector model",
			note: "The marked span is an example. The share is computed from its characters.",
		},
		latency_ms: {
			scene: latencyScene,
			approach: "Clock",
			note: "The times of twenty example answers.",
		},
		total_tokens: {
			scene: tokensScene,
			approach: "Sum",
			note: "One example answer with a rewritten question.",
		},
		cost_usd: {
			scene: costScene,
			approach: "Sum",
			note: "One example answer. The prices are illustrative.",
		},
		citations_outside_context_count: {
			scene: citationsOutsideScene,
			approach: "Path check",
			note: HANDBOOK,
		},
		question_context_similarity: {
			scene: contextSimilarityScene,
			approach: "Angle",
			note: "The similarities are examples. The angles are drawn from them.",
		},
		over_refusal: {
			scene: overRefusalScene,
			approach: "Two questions",
			note: "One example answer and the default threshold of the server.",
		},
		cross_strategy_agreement: {
			scene: agreementScene,
			approach: "Overlap",
			note: HANDBOOK,
		},
		tool_call_count: {
			scene: toolCallsScene,
			approach: "Count",
			note: AGENT_RUN,
		},
		duplicate_search_count: {
			scene: duplicateSearchesScene,
			approach: "Word sets",
			note: AGENT_RUN,
		},
		evidence_path_score: {
			scene: evidencePathScene,
			approach: "Path check",
			note: AGENT_RUN,
		},
		winner: {
			scene: winnerScene,
			approach: "Duel",
			note: "Two example contenders. The cases and the win rate follow the same rules as the server.",
		},
	};

/** The scene of a metric that the user wrote. */
export const CUSTOM_METRIC_SCENE: MetricSceneEntry = {
	scene: customMetricScene,
	approach: "Decision",
	note: "One example metric, Concise. The probability is illustrative.",
};
