import { expect, test } from "vitest";
import {
	frontierSteps,
	niceStep,
	qualityFrontier,
	ticksOf,
} from "./quality-frontier";

const point = (contenderId: string, price: number, quality: number) => ({
	contenderId,
	price,
	quality,
});

test("the frontier keeps each point that adds quality for its price", () => {
	const simple = point("simple", 1, 0.6);
	const hybrid = point("hybrid", 2, 0.7);
	const rerank = point("rerank", 4, 0.65);
	const agentic = point("agentic", 9, 0.85);

	const { frontier, dominated } = qualityFrontier([
		agentic,
		rerank,
		simple,
		hybrid,
	]);

	expect(frontier.map((entry) => entry.contenderId)).toEqual([
		"simple",
		"hybrid",
		"agentic",
	]);
	expect(dominated).toEqual([{ point: rerank, by: hybrid }]);
});

test("of two points at one price, only the better one is on the frontier", () => {
	const { frontier, dominated } = qualityFrontier([
		point("worse", 1, 0.5),
		point("better", 1, 0.8),
	]);

	expect(frontier.map((entry) => entry.contenderId)).toEqual(["better"]);
	expect(dominated[0].point.contenderId).toBe("worse");
});

test("each step gives its gain in points and its price per point", () => {
	const [step] = frontierSteps([point("a", 1, 0.6), point("b", 3, 0.7)]);

	expect(step.qualityGainPoints).toBeCloseTo(10);
	expect(step.extraPrice).toBe(2);
	expect(step.pricePerPoint).toBeCloseTo(0.2);
});

test("a single point has no steps", () => {
	expect(frontierSteps([point("a", 1, 0.6)])).toEqual([]);
});

test("a nice step is 1, 2 or 5 times a power of ten", () => {
	expect(niceStep(9, 5)).toBe(2);
	expect(niceStep(0.012, 5)).toBe(0.005);
	expect(niceStep(7000, 5)).toBe(2000);
	expect(niceStep(0, 5)).toBe(1);
});

test("the ticks are the multiples of the step inside the range", () => {
	expect(ticksOf(0.55, 0.92, 0.1)).toEqual([0.6, 0.7, 0.8, 0.9]);
	expect(ticksOf(0, 0.01, 0.005)).toEqual([0, 0.005, 0.01]);
});
