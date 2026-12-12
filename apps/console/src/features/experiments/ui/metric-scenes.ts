import type { LegendItem } from "@/shared/ui/explainer/ExplainerPlayer";
import type { ExplainerSceneEntry } from "@/shared/ui/explainer/explainer-drawing";
import type { JudgeCriterion } from "../model/metric-explainer-sample";
import {
	EXPLAINED_TOPIC_ORDER,
	type ExplainedTopic,
	METRIC_EXPLAINERS,
} from "../model/metric-explainers";
import { judgeScene } from "./metric-scene-judge";
import { type RetrievalTopic, retrievalScene } from "./metric-scene-retrieval";
import { rougeScene } from "./metric-scene-rouge";
import { winnerScene } from "./metric-scene-winner";

export const METRIC_LEGEND: readonly LegendItem[] = [
	{ label: "The question and model calls", color: "var(--accent-brand)" },
	{ label: "Retrieved and expected sources", color: "var(--accent-diagram)" },
	{ label: "The answer", color: "var(--accent-action)" },
	{ label: "The score", color: "var(--text-strong)" },
];

const isRetrievalTopic = (topic: ExplainedTopic): topic is RetrievalTopic =>
	METRIC_EXPLAINERS[topic].scene === "retrieval";

const isJudgeCriterion = (topic: ExplainedTopic): topic is JudgeCriterion =>
	METRIC_EXPLAINERS[topic].scene === "judge";

function sceneEntryOf(topic: ExplainedTopic): ExplainerSceneEntry | null {
	if (isRetrievalTopic(topic))
		return { scene: retrievalScene(topic), approach: "Ranked list" };
	if (isJudgeCriterion(topic))
		return { scene: judgeScene(topic), approach: "Judge model" };
	if (METRIC_EXPLAINERS[topic].scene === "rouge")
		return { scene: rougeScene, approach: "Word overlap" };
	if (METRIC_EXPLAINERS[topic].scene === "winner")
		return { scene: winnerScene, approach: "Duel" };
	return null;
}

// A new scene function restarts the player, so each entry is built once.
const SCENE_ENTRIES = new Map(
	EXPLAINED_TOPIC_ORDER.map((topic) => [topic, sceneEntryOf(topic)]),
);

/** The animated scene of a metric, or null when its explainer is text only. */
export const metricSceneOf = (topic: ExplainedTopic) =>
	SCENE_ENTRIES.get(topic) ?? null;
