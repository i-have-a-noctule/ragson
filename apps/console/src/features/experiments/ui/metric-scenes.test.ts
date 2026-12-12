import { describe, expect, it } from "vitest";
import {
	EXPLAINED_TOPIC_ORDER,
	METRIC_EXPLAINERS,
} from "../model/metric-explainers";
import { metricSceneOf } from "./metric-scenes";

describe("metric scenes", () => {
	it("animates exactly the topics whose explainer names a scene", () => {
		for (const topic of EXPLAINED_TOPIC_ORDER) {
			const hasScene = METRIC_EXPLAINERS[topic].scene !== null;
			expect(metricSceneOf(topic) !== null).toBe(hasScene);
		}
	});

	it("keeps one scene function per topic, so the player does not restart", () => {
		expect(metricSceneOf("precision_at_k")).toBe(
			metricSceneOf("precision_at_k"),
		);
	});
});
