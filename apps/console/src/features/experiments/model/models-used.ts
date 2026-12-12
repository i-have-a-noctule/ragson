import { type ProviderProvenance, ROLE_LABELS } from "@/features/providers";

const isLabelledRole = (role: string): role is keyof typeof ROLE_LABELS =>
	Object.hasOwn(ROLE_LABELS, role);

export interface ModelUsedRow {
	role: string;
	label: string;
	model: string;
	connection: string;
	source: string;
}

/** One read-only row per role an experiment used, with the fallback said in words. */
export const modelsUsedRows = (
	providers: readonly ProviderProvenance[],
): ModelUsedRow[] =>
	providers.map((provenance) => ({
		role: provenance.role,
		label: isLabelledRole(provenance.role)
			? ROLE_LABELS[provenance.role]
			: provenance.role,
		model: provenance.model,
		connection: provenance.provider_type,
		source: provenance.via_fallback
			? "Default, no model was chosen for this role"
			: "Chosen for this role",
	}));
