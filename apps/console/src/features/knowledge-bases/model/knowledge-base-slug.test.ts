import { expect, test } from "vitest";

import {
	collectionNamesCollide,
	isValidKnowledgeBaseId,
	knowledgeBaseIdFromName,
	knowledgeBaseNamingFor,
} from "./knowledge-base-slug";

test.each([
	["Team Handbook", "team_handbook"],
	["Política de vacaciones 2026", "politica_de_vacaciones_2026"],
	["  --Q1 report--  ", "q1_report"],
	["¿?", ""],
])("%s becomes the id %s", (name, expectedId) => {
	expect(knowledgeBaseIdFromName(name)).toBe(expectedId);
});

test("ids are cut to the server's maximum length without a trailing underscore", () => {
	const knowledgeBaseId = knowledgeBaseIdFromName(`${"a".repeat(36)} b`);
	expect(knowledgeBaseId).toBe("a".repeat(36));
	expect(isValidKnowledgeBaseId(knowledgeBaseId)).toBe(true);
});

test.each(["", "_leading", "Upper", "a".repeat(38)])(
	"%s is not a valid id",
	(knowledgeBaseId) => {
		expect(isValidKnowledgeBaseId(knowledgeBaseId)).toBe(false);
	},
);

test("ids collide when their collections share a prefix segment", () => {
	expect(collectionNamesCollide("testing", "testing")).toBe(true);
	expect(collectionNamesCollide("testing", "testing_workflow_ajustado")).toBe(
		true,
	);
	expect(collectionNamesCollide("testing_workflow_ajustado", "testing")).toBe(
		true,
	);
	expect(collectionNamesCollide("testing2", "testing")).toBe(false);
	expect(collectionNamesCollide("testing_2", "testing")).toBe(true);
	expect(collectionNamesCollide("test", "testing")).toBe(false);
});

test("keeps a free name as typed", () => {
	expect(knowledgeBaseNamingFor("  Team Handbook ", ["noctule_corp"])).toEqual({
		name: "Team Handbook",
		knowledgeBaseId: "team_handbook",
		takenById: null,
		problem: null,
	});
});

test("numbers a repeated name like a file copy", () => {
	expect(knowledgeBaseNamingFor("Wiki", ["wiki"])).toEqual({
		name: "Wiki (2)",
		knowledgeBaseId: "wiki2",
		takenById: "wiki",
		problem: null,
	});
	expect(
		knowledgeBaseNamingFor("Wiki", ["wiki", "wiki2", "wiki3"]),
	).toMatchObject({ name: "Wiki (4)", knowledgeBaseId: "wiki4" });
});

test("numbers a name whose collections would collide with another knowledge base", () => {
	expect(
		knowledgeBaseNamingFor("testing", ["testing_workflow_ajustado"]),
	).toEqual({
		name: "testing (2)",
		knowledgeBaseId: "testing2",
		takenById: "testing_workflow_ajustado",
		problem: null,
	});
});

test("keeps a numbered id within the id length", () => {
	const longName = "a".repeat(40);
	const naming = knowledgeBaseNamingFor(longName, ["a".repeat(37)]);
	expect(naming.knowledgeBaseId).toBe(`${"a".repeat(36)}2`);
	expect(naming.problem).toBeNull();
});

test("reports a name with no letter or digit", () => {
	expect(knowledgeBaseNamingFor("¿?", []).problem).toBe(
		"Use a name with at least one letter or digit.",
	);
});
