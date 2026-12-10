import { useMemo } from "react";
import { ExplainerPlayer } from "@/shared/ui/explainer/ExplainerPlayer";
import type { ExplainerSceneEntry } from "@/shared/ui/explainer/explainer-drawing";
import type { StrategyParameterCatalog } from "../model/strategy-types";
import { pipelineScene } from "./explainer-scene-pipeline";
import { EXPLAINER_SCENES } from "./explainer-scenes";

const PIPELINE_APPROACH = "Pipeline";

const sceneEntryOf = (catalog: StrategyParameterCatalog): ExplainerSceneEntry =>
	EXPLAINER_SCENES[catalog.strategy] ?? {
		scene: pipelineScene(catalog),
		approach: PIPELINE_APPROACH,
	};

export function ArchitectureExplainer({
	catalog,
}: {
	catalog: StrategyParameterCatalog;
}) {
	// A new scene function restarts the player, so the pipeline scene is built once per catalog.
	const { scene, approach } = useMemo(() => sceneEntryOf(catalog), [catalog]);
	return (
		<ExplainerPlayer
			scene={scene}
			approach={approach}
			title={`how ${catalog.label} answers a question`}
			sceneKey={catalog.strategy}
		/>
	);
}
