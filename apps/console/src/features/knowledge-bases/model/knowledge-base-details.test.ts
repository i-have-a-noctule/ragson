import { expect, test } from "vitest";

import {
	canEditDetails,
	detailsFromDraft,
	displayNameOf,
	showsIdBesideName,
} from "./knowledge-base-details";
import type { KnowledgeBaseInfo } from "./knowledge-base-types";

const knowledgeBase: KnowledgeBaseInfo = {
	id: "support_tickets",
	name: null,
	description: null,
	origin: "uploaded",
	ingested: true,
	documents: 3,
	chunks: 12,
	embedding_model: null,
	last_ingested_at: null,
	last_ingestion_error: null,
	source_files: [],
	text_language: "english",
	preloaded: false,
};

test("falls back to the id when the knowledge base has no name", () => {
	expect(displayNameOf(knowledgeBase)).toBe("support_tickets");
	expect(displayNameOf({ ...knowledgeBase, name: "  " })).toBe(
		"support_tickets",
	);
	expect(showsIdBesideName(knowledgeBase)).toBe(false);
});

test("shows the id beside a name only when they differ", () => {
	const named = { ...knowledgeBase, name: "Support tickets" };
	expect(displayNameOf(named)).toBe("Support tickets");
	expect(showsIdBesideName(named)).toBe(true);
	expect(showsIdBesideName({ ...knowledgeBase, name: "support_tickets" })).toBe(
		false,
	);
});

test("only uploaded and imported knowledge bases are editable", () => {
	expect(canEditDetails(knowledgeBase)).toBe(true);
	expect(canEditDetails({ ...knowledgeBase, origin: "imported" })).toBe(true);
	expect(canEditDetails({ ...knowledgeBase, origin: "built_in" })).toBe(false);
});

test("trims the draft and refuses a blank name", () => {
	expect(detailsFromDraft("  Support  ", "  ", "english")).toEqual({
		name: "Support",
		description: null,
		text_language: "english",
	});
	expect(detailsFromDraft("Support", " Tickets ", "spanish")).toEqual({
		name: "Support",
		description: "Tickets",
		text_language: "spanish",
	});
	expect(detailsFromDraft("   ", "Tickets", "english")).toBeNull();
});
