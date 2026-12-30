import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";

/** A metric that the user writes: the Scoreboard column of the metric plays it. */
export const customMetricLoop: ConceptLoop = {
	name: "Your own metric",
	question: "How does a question that you write become a score?",
	loadScene: () =>
		import("./custom-metric-scene").then(
			({ customMetricScene }) => customMetricScene,
		),
};
