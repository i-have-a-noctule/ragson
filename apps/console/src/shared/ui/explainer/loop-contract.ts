import type { ConceptLoop } from "./concept-loop";
import { ExplainerTimeline, svg } from "./explainer-drawing";

const SMALLEST_TEXT_PX = 11;
const LONGEST_LOOP_MS = 5000;
const DASHES = /[\u2013\u2014]/;

/** What is wrong with one loop, for the tests of the features that own loops. */
export async function loopProblems(loop: ConceptLoop): Promise<string[]> {
	const root = svg("svg");
	const timeline = new ExplainerTimeline();
	(await loop.loadScene())(root, timeline);
	timeline.seal();
	timeline.render(timeline.total);
	const labels = [...root.querySelectorAll("text")];
	const words = [loop.name, loop.question].concat(
		labels.map((label) => label.textContent ?? ""),
	);
	const problems: string[] = [];
	if (labels.length === 0) problems.push("no text");
	if (timeline.total > LONGEST_LOOP_MS)
		problems.push(`${timeline.total} ms long`);
	if (
		labels.some(
			(label) => Number.parseFloat(label.style.fontSize) < SMALLEST_TEXT_PX,
		)
	)
		problems.push("text below 11 px");
	if (words.some((word) => DASHES.test(word))) problems.push("a long dash");
	return problems.map((problem) => `${loop.name}: ${problem}`);
}
