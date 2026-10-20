import { z } from "zod";

import { PROVIDER_ROLES, ROLE_LABELS } from "./provider-roles";
import type {
	ProviderRole,
	ProviderSelection,
	ProviderSelections,
} from "./provider-types";

export const PROVIDER_SELECTIONS_STORAGE_KEY =
	"rag-arena.provider-selections.v1";

export const storedSelectionsSchema = z.record(z.string(), z.unknown());
export type StoredSelections = z.infer<typeof storedSelectionsSchema>;

const selectionSchema = z.object({
	connection_id: z.string(),
	model: z.string(),
});

// A model id may be empty while the user still chooses one; `chosenProviders` and `missingModelMessage` handle it.
export function knownSelections(
	stored: StoredSelections,
	knownConnectionIds: ReadonlySet<string>,
): ProviderSelections {
	const selections: ProviderSelections = {};
	for (const role of PROVIDER_ROLES) {
		const parsed = selectionSchema.safeParse(stored[role]);
		if (parsed.success && knownConnectionIds.has(parsed.data.connection_id)) {
			selections[role] = parsed.data;
		}
	}
	return selections;
}

export function chosenProviders(
	selections: ProviderSelections,
): ProviderSelections {
	const chosen: ProviderSelections = {};
	for (const role of PROVIDER_ROLES) {
		const selection = selections[role];
		if (selection) {
			chosen[role] = {
				connection_id: selection.connection_id,
				model: selection.model.trim(),
			};
		}
	}
	return chosen;
}

export function missingModelMessage(
	selections: ProviderSelections,
): string | null {
	const roleMissingModel = PROVIDER_ROLES.find(
		(role) => selections[role] && !selections[role]?.model.trim(),
	);
	return roleMissingModel
		? `Pick a model for ${ROLE_LABELS[roleMissingModel]} or set it back to Default.`
		: null;
}

export const completeSelection = (
	selection: ProviderSelection | undefined,
): ProviderSelection | null => (selection?.model.trim() ? selection : null);

export function withoutRole(
	selections: ProviderSelections,
	role: ProviderRole,
): ProviderSelections {
	const { [role]: _removed, ...remainingSelections } = selections;
	return remainingSelections;
}
