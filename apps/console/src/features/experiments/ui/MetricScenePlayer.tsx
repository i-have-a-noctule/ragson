import { ExplainerPlayer } from "@/shared/ui/explainer/ExplainerPlayer";
import type { ExplainedTopic } from "../model/metric-explainers";
import {
	CUSTOM_METRIC_SCENE,
	METRIC_LEGEND,
	METRIC_SCENES,
} from "./metric-scenes";

interface MetricScenePlayerProps {
	/** A metric of Ragson or the winner pick; null plays a metric that the user wrote. */
	topic: ExplainedTopic | null;
	/** What the scene explains, for its accessible name. */
	title: string;
}

/** Plays the scene of one metric. It holds every scene, so the drawer loads it on demand. */
export function MetricScenePlayer({ topic, title }: MetricScenePlayerProps) {
	const { scene, approach, note } = topic
		? METRIC_SCENES[topic]
		: CUSTOM_METRIC_SCENE;
	return (
		<ExplainerPlayer
			scene={scene}
			approach={approach}
			title={title}
			sceneKey={topic ?? "custom"}
			meta={note}
			legend={METRIC_LEGEND}
		/>
	);
}
