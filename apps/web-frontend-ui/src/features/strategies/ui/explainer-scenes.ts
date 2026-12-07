import type { StrategyName } from "../model/strategy-types";
import type { ExplainerScene } from "./explainer-drawing";
import { agenticScene } from "./explainer-scene-agentic";
import { evidenceJudgeScene } from "./explainer-scene-evidence-judge";
import { hybridScene } from "./explainer-scene-hybrid";
import { knowledgeGraphScene } from "./explainer-scene-knowledge-graph";
import { multiQueryScene } from "./explainer-scene-multi-query";
import { rerankScene } from "./explainer-scene-rerank";
import { simpleScene } from "./explainer-scene-simple";

export interface ExplainerSceneEntry {
	scene: ExplainerScene;
	approach: string;
}

// Each architecture is explained with its own visual approach, so no two read the same. A strategy
// with no entry gets the generic pipeline scene.
export const EXPLAINER_SCENES: Partial<
	Record<StrategyName, ExplainerSceneEntry>
> = {
	simple: { scene: simpleScene, approach: "Vector space" },
	hybrid_bm25: { scene: hybridScene, approach: "Leaderboard" },
	hybrid_bm25_rerank: { scene: rerankScene, approach: "Signal flow" },
	evidence_judge: { scene: evidenceJudgeScene, approach: "Inspection gate" },
	knowledge_graph: { scene: knowledgeGraphScene, approach: "Concept network" },
	multi_query: { scene: multiQueryScene, approach: "Prism" },
	agentic: { scene: agenticScene, approach: "Think, act, observe" },
};
