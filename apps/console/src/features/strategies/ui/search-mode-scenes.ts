import type { ExplainerScene } from "@/shared/ui/explainer/explainer-drawing";
import {
	ANSWER,
	caption,
	draw,
	drop,
	FOUND,
	flow,
	MODEL,
	node,
	pulse,
	REST,
} from "@/shared/ui/explainer/explainer-marks";

const classicRagScene: ExplainerScene = (root, timeline) => {
	const question = node(root, 8, 46, 62, 32, "Question", REST);
	const search = node(root, 92, 46, 54, 32, "Search", FOUND);
	const model = node(root, 168, 46, 54, 32, "Model");
	const answer = node(root, 244, 46, 62, 32, "Answer", ANSWER);
	pulse(timeline, question.frame, 100);
	draw(timeline, flow(root, 70, 62, 92, 62, MODEL), 400, 300);
	pulse(timeline, search.frame, 700);
	draw(timeline, flow(root, 146, 62, 168, 62, FOUND), 1100, 300);
	pulse(timeline, model.frame, 1400);
	draw(timeline, flow(root, 222, 62, 244, 62, ANSWER), 1800, 300);
	pulse(timeline, answer.frame, 2100);
	caption(root, timeline, "Ragson searches once", 2300);
};

const SEARCH_ROUNDS = [0, 1];
const ROUND_MS = 900;

const ragAsToolScene: ExplainerScene = (root, timeline) => {
	const question = node(root, 8, 46, 62, 32, "Question", REST);
	const model = node(root, 92, 46, 54, 32, "Model");
	const answer = node(root, 244, 46, 62, 32, "Answer", ANSWER);
	const search = node(root, 168, 4, 54, 28, "Search", FOUND);
	pulse(timeline, question.frame, 100);
	draw(timeline, flow(root, 70, 62, 92, 62, MODEL), 400, 300);
	for (const round of SEARCH_ROUNDS) {
		const startsAt = 800 + round * ROUND_MS;
		const ask = drop(root, 112, 46, 168, 14, MODEL);
		ask.setAttribute("d", "M112 46 C112 20 136 14 168 14");
		draw(timeline, ask, startsAt, 360);
		pulse(timeline, search.frame, startsAt + 340);
		const reply = drop(root, 195, 32, 146, 54, FOUND);
		reply.setAttribute("d", "M195 32 C195 48 174 54 146 54");
		draw(timeline, reply, startsAt + 420, 360);
		pulse(timeline, model.frame, startsAt + 760);
		const isLastRound = round === SEARCH_ROUNDS.length - 1;
		if (!isLastRound)
			for (const path of [ask, reply])
				timeline.to(path, { opacity: [1, 0] }, startsAt + 850, 40);
	}
	draw(timeline, flow(root, 146, 66, 244, 66, ANSWER), 2700, 400);
	pulse(timeline, answer.frame, 3100);
	caption(root, timeline, "the model searches, and can search again", 3200);
};

/** One scene for each value of the "Who searches" setting. */
export const SEARCH_MODE_SCENES: ReadonlyMap<string, ExplainerScene> = new Map([
	["inject", classicRagScene],
	["search_tool", ragAsToolScene],
]);
