import { describe, expect, it } from "vitest";
import {
	type ExplainerScene,
	ExplainerTimeline,
	svg,
} from "@/shared/ui/explainer/explainer-drawing";
import { EXPLAINED_TOPIC_ORDER } from "../model/metric-explainers";
import { CUSTOM_METRIC_SCENE, METRIC_SCENES } from "./metric-scenes";

const SPENDING_AND_CHECKS = [
	"token_recall",
	"sentence_support",
	"gate_pass_rate",
	"latency_ms",
	"tool_call_count",
] as const;

function drawn(scene: ExplainerScene) {
	const root = svg("svg");
	const timeline = new ExplainerTimeline();
	scene(root, timeline);
	timeline.seal();
	return { root, timeline };
}

describe("metric scenes", () => {
	it("animates every topic of the metric drawer, step by step", () => {
		for (const topic of EXPLAINED_TOPIC_ORDER) {
			const { root, timeline } = drawn(METRIC_SCENES[topic].scene);
			expect(root.childElementCount, topic).toBeGreaterThan(0);
			expect(timeline.steps.length, topic).toBeGreaterThan(1);
		}
		expect(drawn(CUSTOM_METRIC_SCENE.scene).timeline.steps).toHaveLength(4);
	});

	it("ends on the score that the sample gives", () => {
		const scores = SPENDING_AND_CHECKS.map((topic) => {
			const { root, timeline } = drawn(METRIC_SCENES[topic].scene);
			timeline.render(timeline.total);
			return root.querySelector(".diagram-display")?.textContent;
		});
		expect(scores).toEqual(["69%", "60%", "85%", "1.62 s", "4"]);
	});
});
