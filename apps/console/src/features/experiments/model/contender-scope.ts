import type { ConceptFilter, TrustTier } from "./experiment-types";

/** The part of the knowledge base a contender searches; every empty field allows any value. */
export interface ScopeDraft {
	rootFolders: readonly string[];
	conceptTypes: readonly string[];
	tags: readonly string[];
	statuses: readonly string[];
	trustTiers: readonly TrustTier[];
	excludeStale: boolean;
}

export const WHOLE_INDEX: ScopeDraft = {
	rootFolders: [],
	conceptTypes: [],
	tags: [],
	statuses: [],
	trustTiers: [],
	excludeStale: false,
};

export const WHOLE_INDEX_LABEL = "Whole index";
const FRESH_ONLY_LABEL = "Fresh only";
const PART_SEPARATOR = " · ";

export type ScopeValueField = Exclude<keyof ScopeDraft, "excludeStale">;

/** The wire name of a value list: the same in a concept filter and in the vocabulary. */
export type ScopeWireField = Exclude<keyof ConceptFilter, "exclude_stale">;

/** The value lists in the order the fold shows them, each with its label and its wire name. */
export const SCOPE_VALUE_FIELDS: readonly {
	field: ScopeValueField;
	wireField: ScopeWireField;
	label: string;
}[] = [
	{ field: "rootFolders", wireField: "root_folders", label: "Root folders" },
	{ field: "conceptTypes", wireField: "concept_types", label: "Concept types" },
	{ field: "tags", wireField: "tags", label: "Tags" },
	{ field: "statuses", wireField: "statuses", label: "Statuses" },
	{ field: "trustTiers", wireField: "trust_tiers", label: "Trust tiers" },
];

/** How many parts of the scope limit the search. */
export const scopeChangeCount = (scope: ScopeDraft): number =>
	SCOPE_VALUE_FIELDS.filter(({ field }) => scope[field].length > 0).length +
	(scope.excludeStale ? 1 : 0);

/** The filter the request sends, or null when the contender searches the whole index. */
export function scopeFilterOf(scope: ScopeDraft): ConceptFilter | null {
	if (scopeChangeCount(scope) === 0) return null;
	return {
		root_folders: [...scope.rootFolders],
		concept_types: [...scope.conceptTypes],
		tags: [...scope.tags],
		statuses: [...scope.statuses],
		trust_tiers: [...scope.trustTiers],
		exclude_stale: scope.excludeStale,
	};
}

/** A stored filter read back into the form, so a scope shows the same on every screen. */
export const scopeDraftOf = (
	filter: ConceptFilter | null | undefined,
): ScopeDraft =>
	filter
		? {
				rootFolders: filter.root_folders,
				conceptTypes: filter.concept_types,
				tags: filter.tags,
				statuses: filter.statuses,
				trustTiers: filter.trust_tiers,
				excludeStale: filter.exclude_stale,
			}
		: WHOLE_INDEX;

/** One line for a scope: each limited field with its values, then Fresh only. */
export function scopeLabel(scope: ScopeDraft): string {
	const parts = SCOPE_VALUE_FIELDS.filter(
		({ field }) => scope[field].length > 0,
	).map(({ field, label }) => `${label}: ${scope[field].join(", ")}`);
	if (scope.excludeStale) parts.push(FRESH_ONLY_LABEL);
	return parts.length > 0 ? parts.join(PART_SEPARATOR) : WHOLE_INDEX_LABEL;
}

/** The short name part of a scope: the values of its one field, else Fresh only, else the count. */
export function scopeNamePart(scope: ScopeDraft): string | null {
	const limitedFields = SCOPE_VALUE_FIELDS.filter(
		({ field }) => scope[field].length > 0,
	);
	if (limitedFields.length === 0)
		return scope.excludeStale ? FRESH_ONLY_LABEL : null;
	if (limitedFields.length === 1 && !scope.excludeStale)
		return scope[limitedFields[0].field].join(", ");
	return `Scope of ${scopeChangeCount(scope)}`;
}

export const withToggledValue = (
	scope: ScopeDraft,
	field: ScopeValueField,
	value: string,
): ScopeDraft => {
	const values: readonly string[] = scope[field];
	const toggled = values.includes(value)
		? values.filter((each) => each !== value)
		: [...values, value];
	return { ...scope, [field]: toggled };
};

export const scopeHasValue = (
	scope: ScopeDraft,
	field: ScopeValueField,
	value: string,
): boolean => scope[field].some((each) => each === value);
