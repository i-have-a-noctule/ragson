import type {
	KnowledgeBaseDetails,
	KnowledgeBaseInfo,
	TextLanguage,
} from "./knowledge-base-types";

// Mirrors MAX_KNOWLEDGE_BASE_*_CHARACTERS in ragson_server/application/knowledge_bases/schemas.py.
export const KNOWLEDGE_BASE_NAME_MAXIMUM_LENGTH = 120;
export const KNOWLEDGE_BASE_DESCRIPTION_MAXIMUM_LENGTH = 2000;

export function displayNameOf(knowledgeBase: KnowledgeBaseInfo): string {
	return knowledgeBase.name?.trim() || knowledgeBase.id;
}

export function showsIdBesideName(knowledgeBase: KnowledgeBaseInfo): boolean {
	return displayNameOf(knowledgeBase) !== knowledgeBase.id;
}

export function canEditDetails(knowledgeBase: KnowledgeBaseInfo): boolean {
	return knowledgeBase.origin !== "built_in";
}

export function detailsFromDraft(
	name: string,
	description: string,
	textLanguage: TextLanguage,
): KnowledgeBaseDetails | null {
	const trimmedName = name.trim();
	if (!trimmedName) return null;
	return {
		name: trimmedName,
		description: description.trim() || null,
		text_language: textLanguage,
	};
}
