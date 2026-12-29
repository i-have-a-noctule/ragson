import type { ReactNode } from "react";
import type { ConceptLoop } from "@/shared/ui/explainer/concept-loop";
import { LoopLabel } from "@/shared/ui/explainer/LoopCard";
import { metricTopicLoop } from "./metric-loops";

const scenes = () => import("./verdict-loop-scenes");

export const VERDICT_LOOPS = {
	winner: metricTopicLoop("winner"),
	too_close: {
		name: "Too close to call",
		question: "Why does a higher score not always win?",
		loadScene: () => scenes().then(({ tooCloseLoop }) => tooCloseLoop),
	},
	confidence_interval: {
		name: "95% confidence interval",
		question: "How far could this score move with other questions?",
		loadScene: () =>
			scenes().then(({ confidenceIntervalLoop }) => confidenceIntervalLoop),
	},
	price_of_quality: {
		name: "Price of quality",
		question: "Which contenders are worth what they cost?",
		loadScene: () =>
			scenes().then(({ priceOfQualityLoop }) => priceOfQualityLoop),
	},
} as const satisfies Record<string, ConceptLoop>;

export type VerdictConcept = keyof typeof VERDICT_LOOPS;

interface VerdictLoopLabelProps {
	concept: VerdictConcept;
	/** The label that names the concept: text, a heading or a pill, never a control. */
	children: ReactNode;
	/** One quiet line under the loop, for example where to read more. */
	note?: ReactNode;
}

/** A label of the verdict that plays how its concept works, on hover, on focus and on a tap. */
export function VerdictLoopLabel({
	concept,
	children,
	note,
}: VerdictLoopLabelProps) {
	return (
		<LoopLabel loop={VERDICT_LOOPS[concept]} note={note}>
			{children}
		</LoopLabel>
	);
}
