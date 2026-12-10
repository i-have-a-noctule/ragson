import type { ExplainerSceneEntry } from "@/shared/ui/explainer/explainer-drawing";
import type { EnrichmentTechnique } from "../model/query-enrichment";
import { decompositionScene } from "./explainer-scene-decomposition";
import { expansionScene } from "./explainer-scene-expansion";
import { hypotheticalAnswerScene } from "./explainer-scene-hypothetical-answer";
import { rewritingScene } from "./explainer-scene-rewriting";
import { routingScene } from "./explainer-scene-routing";

export const ENRICHMENT_SCENES: Readonly<
	Record<EnrichmentTechnique, ExplainerSceneEntry>
> = {
	routing: { scene: routingScene, approach: "Folder gate" },
	rewriting: { scene: rewritingScene, approach: "Translation" },
	decomposition: { scene: decompositionScene, approach: "Split and fuse" },
	expansion: { scene: expansionScene, approach: "Word cloud" },
	hypothetical_answer: {
		scene: hypotheticalAnswerScene,
		approach: "Embedding space",
	},
};
