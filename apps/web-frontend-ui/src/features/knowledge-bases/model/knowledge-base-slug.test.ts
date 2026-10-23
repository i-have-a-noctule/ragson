import { expect, test } from "vitest";

import {
	isValidKnowledgeBaseId,
	knowledgeBaseIdFromName,
	newKnowledgeBaseIdProblem,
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

test("a new id must be valid and unused", () => {
	expect(newKnowledgeBaseIdProblem("", [])).toBe(
		"Use a name with at least one letter or digit.",
	);
	expect(newKnowledgeBaseIdProblem("wiki", ["wiki"])).toBe(
		"A knowledge base with the id wiki already exists.",
	);
	expect(newKnowledgeBaseIdProblem("wiki", ["noctule_corp"])).toBeNull();
});
