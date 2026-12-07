import { PROVIDER_ROLES, ROLE_LABELS } from "./provider-roles";
import type { ProviderSelections } from "./provider-types";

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
