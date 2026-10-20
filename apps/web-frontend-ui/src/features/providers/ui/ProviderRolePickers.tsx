import { Alert } from "@/shared/ui/Alert";
import { useProviders } from "../api/provider-queries";
import {
	connectionsForRole,
	describeConnectionForRole,
	describeRoleDefault,
	PROVIDER_ROLES,
	ROLE_CAPABILITY,
	ROLE_LABELS,
} from "../model/provider-roles";
import { withoutRole } from "../model/provider-selections";
import type { ProviderRole } from "../model/provider-types";
import { ModelCombobox } from "./ModelCombobox";
import { useProviderSelections } from "./useProviderSelections";

const DEFAULT_OPTION_VALUE = "";
const OPTIONAL_ROLES = new Set<ProviderRole>(["decision", "rerank"]);
const EMBEDDING_CHANGE_WARNING =
	"Changing embedding requires an index built with this model.";
export function ProviderRolePickers() {
	const providers = useProviders();
	const { selections, changeSelections: onSelectionsChange } =
		useProviderSelections();
	if (providers.status === "loading")
		return <span className="skeleton skeleton-option" />;
	if (providers.status === "failed")
		return <Alert announces={false}>{providers.message}</Alert>;

	const { connections, defaults, catalog } = providers;
	const liveListingTypes = new Set(
		catalog.types
			.filter((providerType) => providerType.supports_live_model_listing)
			.map((providerType) => providerType.provider_type),
	);
	const chooseConnection = (role: ProviderRole, connectionId: string) => {
		const otherSelections = withoutRole(selections, role);
		onSelectionsChange(
			connectionId
				? {
						...otherSelections,
						[role]: { connection_id: connectionId, model: "" },
					}
				: otherSelections,
		);
	};
	const chooseModel = (role: ProviderRole, model: string) => {
		const selection = selections[role];
		if (selection)
			onSelectionsChange({ ...selections, [role]: { ...selection, model } });
	};

	return (
		<div className="provider-pickers">
			{PROVIDER_ROLES.map((role) => {
				const selection = selections[role];
				const selectId = `run-provider-${role}`;
				const selectedConnection = connections.find(
					(connection) => connection.connection_id === selection?.connection_id,
				);
				return (
					<div key={role} className="provider-picker">
						<label className="field-label" htmlFor={selectId}>
							{ROLE_LABELS[role]}
							{OPTIONAL_ROLES.has(role) && (
								<span className="tag">Optional</span>
							)}
						</label>
						<select
							id={selectId}
							className="select-input"
							value={selection?.connection_id ?? DEFAULT_OPTION_VALUE}
							onChange={(event) => chooseConnection(role, event.target.value)}
						>
							<option value={DEFAULT_OPTION_VALUE}>
								Default ({describeRoleDefault(role, defaults, connections)})
							</option>
							{connectionsForRole(role, connections).map((connection) => (
								<option
									key={connection.connection_id}
									value={connection.connection_id}
								>
									{describeConnectionForRole(role, connection)}
								</option>
							))}
						</select>
						{selection && (
							<ModelCombobox
								key={selection.connection_id}
								id={`${selectId}-model`}
								label={`${ROLE_LABELS[role]} model`}
								connectionId={selection.connection_id}
								capability={ROLE_CAPABILITY[role]}
								value={selection.model}
								supportsLiveListing={Boolean(
									selectedConnection &&
										liveListingTypes.has(selectedConnection.provider_type),
								)}
								onChange={(model) => chooseModel(role, model)}
							/>
						)}
						{role === "embedding" && selection && (
							<p className="hint">{EMBEDDING_CHANGE_WARNING}</p>
						)}
					</div>
				);
			})}
		</div>
	);
}
