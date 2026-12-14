import { useProviders } from "../api/provider-queries";
import type { ProviderRole, ProviderSelection } from "../model/provider-types";

/** The role default chosen on the Models screen, which a job uses when it names no model. */
export function useRoleDefault(role: ProviderRole): ProviderSelection | null {
	const providers = useProviders();
	return providers.status === "ready"
		? (providers.defaults.defaults[role] ?? null)
		: null;
}
