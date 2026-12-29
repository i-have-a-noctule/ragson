import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";

export const ANSWER_APPROACH_LOOP: ConceptLoop = {
	name: "Answer approach",
	question: "What does the model do before it writes the answer?",
	loadScene: () =>
		import("./answer-approach-loop-scene").then(
			({ answerApproachLoop }) => answerApproachLoop,
		),
};
