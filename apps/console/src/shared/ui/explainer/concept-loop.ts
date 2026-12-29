import type { ExplainerScene } from "./explainer-drawing";

export type BetterDirection = "higher" | "lower";

/** One named concept of the console with the short loop that explains it. */
export interface ConceptLoop {
	name: string;
	/** What the concept answers or decides, as one question. */
	question: string;
	/** Loads the drawing on the first play, so a page never pays for a loop that nobody opens. */
	loadScene: () => Promise<ExplainerScene>;
	/** Which way a score is good; a setting has none. */
	better?: BetterDirection;
}
