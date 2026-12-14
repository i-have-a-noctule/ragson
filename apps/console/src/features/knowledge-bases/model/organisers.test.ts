import { expect, test } from "vitest";
import { inOrganiserOrder } from "./organisers";

test("puts the agent first, then local clustering, then any other organiser", () => {
	expect(
		inOrganiserOrder([
			{ composer: "hybrid_topic" },
			{ composer: "semantic_topic" },
			{ composer: "agentic" },
		]).map((organiser) => organiser.composer),
	).toEqual(["agentic", "semantic_topic", "hybrid_topic"]);
});
