import type { ExplainerSceneEntry } from "@/shared/ui/explainer/explainer-drawing";
import type { StrategyName } from "../model/strategy-types";
import { entityGraphScene } from "./explainer-scene-entity-graph";
import { evidenceJudgeScene } from "./explainer-scene-evidence-judge";
import { hybridScene } from "./explainer-scene-hybrid";
import { justGrepScene } from "./explainer-scene-just-grep";
import { knowledgeGraphScene } from "./explainer-scene-knowledge-graph";
import { rerankScene } from "./explainer-scene-rerank";
import { simpleScene } from "./explainer-scene-simple";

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
	entity_graph: { scene: entityGraphScene, approach: "Walk through facts" },
	just_grep: { scene: justGrepScene, approach: "Grep, read, repeat" },
};
