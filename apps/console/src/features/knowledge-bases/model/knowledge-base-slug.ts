// Mirrors KNOWLEDGE_BASE_ID_PATTERN in ragson_server/application/knowledge_base_drafts/storage.py.
const KNOWLEDGE_BASE_ID_PATTERN = /^[a-z0-9][a-z0-9_]{0,36}$/;
const MAXIMUM_KNOWLEDGE_BASE_ID_LENGTH = 37;
const COMBINING_MARKS = /\p{M}/gu;
const NON_ID_CHARACTERS = /[^a-z0-9]+/g;
const EDGE_UNDERSCORES = /^_+|_+$/g;

export function knowledgeBaseIdFromName(name: string): string {
	return name
		.normalize("NFKD")
		.replace(COMBINING_MARKS, "")
		.toLowerCase()
		.replace(NON_ID_CHARACTERS, "_")
		.replace(EDGE_UNDERSCORES, "")
		.slice(0, MAXIMUM_KNOWLEDGE_BASE_ID_LENGTH)
		.replace(EDGE_UNDERSCORES, "");
}

export const isValidKnowledgeBaseId = (knowledgeBaseId: string) =>
	KNOWLEDGE_BASE_ID_PATTERN.test(knowledgeBaseId);

// Mirror ragson_sdk/vector_stores/naming.py (collection_name_prefix_for) and _collection_names_collide in
// ragson_server/application/knowledge_base_drafts/storage.py: two ids collide when their vector
// collection prefixes are equal, or one is the other plus "_" and more.
const COLLECTION_NAME_PREFIX = "knowledge_base_";
const COLLECTION_PREFIX_BUDGET = 63 - 10 - 1;
const COLLECTION_ID_SEPARATOR = "_";
const FIRST_COPY_NUMBER = 2;
const LAST_COPY_NUMBER = 99;
const INVALID_NAME_MESSAGE = "Use a name with at least one letter or digit.";

const collectionPrefixOf = (knowledgeBaseId: string) =>
	`${COLLECTION_NAME_PREFIX}${knowledgeBaseId.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`.slice(
		0,
		COLLECTION_PREFIX_BUDGET,
	);

export function collectionNamesCollide(
	knowledgeBaseId: string,
	otherId: string,
): boolean {
	const prefix = collectionPrefixOf(knowledgeBaseId);
	const otherPrefix = collectionPrefixOf(otherId);
	return (
		prefix === otherPrefix ||
		prefix.startsWith(`${otherPrefix}${COLLECTION_ID_SEPARATOR}`) ||
		otherPrefix.startsWith(`${prefix}${COLLECTION_ID_SEPARATOR}`)
	);
}

const conflictOf = (knowledgeBaseId: string, knownIds: readonly string[]) =>
	knownIds.find((knownId) =>
		collectionNamesCollide(knowledgeBaseId, knownId),
	) ?? null;

// A copy number joins the id with no separator: "wiki2", not "wiki_2", which would collide with "wiki".
const copyIdOf = (knowledgeBaseId: string, copyNumber: number) => {
	const suffix = String(copyNumber);
	return `${knowledgeBaseId
		.slice(0, MAXIMUM_KNOWLEDGE_BASE_ID_LENGTH - suffix.length)
		.replace(EDGE_UNDERSCORES, "")}${suffix}`;
};

export interface KnowledgeBaseNaming {
	/** The name the knowledge base is created with: the typed name, or a numbered copy of it. */
	name: string;
	knowledgeBaseId: string;
	/** The existing knowledge base that made the typed name unavailable, if any. */
	takenById: string | null;
	problem: string | null;
}

/**
 * The name and id a new knowledge base gets. A name whose id is taken, or would share vector
 * collections with another one, becomes the first free copy: "Wiki (2)" with the id "wiki2", then (3).
 */
export function knowledgeBaseNamingFor(
	typedName: string,
	knownIds: readonly string[],
): KnowledgeBaseNaming {
	const name = typedName.trim();
	const knowledgeBaseId = knowledgeBaseIdFromName(name);
	if (!isValidKnowledgeBaseId(knowledgeBaseId))
		return {
			name,
			knowledgeBaseId,
			takenById: null,
			problem: INVALID_NAME_MESSAGE,
		};
	const takenById = conflictOf(knowledgeBaseId, knownIds);
	if (takenById === null)
		return { name, knowledgeBaseId, takenById: null, problem: null };
	for (
		let copyNumber = FIRST_COPY_NUMBER;
		copyNumber <= LAST_COPY_NUMBER;
		copyNumber += 1
	) {
		const copyId = copyIdOf(knowledgeBaseId, copyNumber);
		if (isValidKnowledgeBaseId(copyId) && conflictOf(copyId, knownIds) === null)
			return {
				name: `${name} (${copyNumber})`,
				knowledgeBaseId: copyId,
				takenById,
				problem: null,
			};
	}
	return {
		name,
		knowledgeBaseId,
		takenById,
		problem: `This name would share storage with the knowledge base ${takenById}. Choose a name that starts with other words.`,
	};
}
