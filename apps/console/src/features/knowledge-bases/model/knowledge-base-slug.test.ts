/**
 * The name that a new knowledge base gets when another one is close to it.
 *
 * Catches:
 * - a second knowledge base that writes into the collections of the first one
 * - a refused name whose message blames copies that nobody made
 */
import { expect, test } from "vitest";
import { knowledgeBaseNamingFor } from "./knowledge-base-slug";

test("a name that is taken becomes its first free copy", () => {
	const naming = knowledgeBaseNamingFor("Wiki", ["wiki", "wiki2"]);

	expect(naming).toMatchObject({
		name: "Wiki (3)",
		knowledgeBaseId: "wiki3",
		problem: null,
	});
});

test("a name that starts with another one says which one blocks it", () => {
	const naming = knowledgeBaseNamingFor("Wiki team", ["wiki"]);

	expect(naming.problem).toBe(
		"This name would share storage with the knowledge base wiki. Choose a name that starts with other words.",
	);
});
