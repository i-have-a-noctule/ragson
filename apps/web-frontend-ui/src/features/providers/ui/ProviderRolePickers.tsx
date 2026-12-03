import { Cpu } from "lucide-react";
import { Alert } from "@/shared/ui/Alert";
import { Label } from "@/shared/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/ui/select";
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

const DEFAULT_OPTION_VALUE = "role-default";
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
			connectionId !== DEFAULT_OPTION_VALUE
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
						<Label htmlFor={selectId} icon={Cpu}>
							{ROLE_LABELS[role]}
							{OPTIONAL_ROLES.has(role) && (
								<span className="tag">Optional</span>
							)}
						</Label>
						<Select
							value={selection?.connection_id ?? DEFAULT_OPTION_VALUE}
							onValueChange={(connectionId) =>
								chooseConnection(role, connectionId)
							}
						>
							<SelectTrigger id={selectId}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value={DEFAULT_OPTION_VALUE}>
									Default ({describeRoleDefault(role, defaults, connections)})
								</SelectItem>
								{connectionsForRole(role, connections).map((connection) => (
									<SelectItem
										key={connection.connection_id}
										value={connection.connection_id}
									>
										{describeConnectionForRole(role, connection)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{selection && (
							<ModelCombobox
								key={selection.connection_id}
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
