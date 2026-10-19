import { ModelCombobox } from '@/components/providers/ModelCombobox';
import { Alert } from '@/components/shared/Alert';
import type { ProvidersState } from '@/hooks/useProviders';
import { connectionsForRole } from '@/lib/providerSelections';
import {
	PROVIDER_ROLES,
	type ProviderConnectionView,
	type ProviderRole,
	type ProviderSelections,
	ROLE_CAPABILITY,
	ROLE_LABELS,
	type RoleDefaultsView,
} from '@/lib/providers/schemas';

const DEFAULT_OPTION_VALUE = '';
const OPTIONAL_ROLES = new Set<ProviderRole>(['decision', 'rerank']);
const EMBEDDING_CHANGE_WARNING = 'Changing embedding requires an index built with this model.';
const FALLBACK_LABELS: Partial<Record<ProviderRole, string>> = {
	judge_llm: 'uses LLM',
	rerank: 'LLM listwise',
	decision: 'off',
};

interface ProviderRolePickersProps {
	providers: ProvidersState;
	selections: ProviderSelections;
	onSelectionsChange: (selections: ProviderSelections) => void;
}

function defaultLabel(role: ProviderRole, defaults: RoleDefaultsView, connections: ProviderConnectionView[]): string {
	const selection = defaults.defaults[role];
	if (!selection) return FALLBACK_LABELS[role] ?? 'none';
	const connection = connections.find((candidate) => candidate.connection_id === selection.connection_id);
	return `${connection?.display_name ?? selection.connection_id}, ${selection.model}`;
}

function connectionLabel(role: ProviderRole, connection: ProviderConnectionView): string {
	const isListwiseFallback = role === 'rerank' && !connection.enabled_capabilities.includes('rerank');
	return isListwiseFallback ? `${connection.display_name} (LLM listwise)` : connection.display_name;
}

function withoutRole(selections: ProviderSelections, role: ProviderRole): ProviderSelections {
	const remainingSelections = { ...selections };
	delete remainingSelections[role];
	return remainingSelections;
}

export function ProviderRolePickers({ providers, selections, onSelectionsChange }: ProviderRolePickersProps) {
	if (providers.status === 'loading') return <span className="skeleton skeleton-option" />;
	if (providers.status === 'failed') return <Alert announces={false}>{providers.message}</Alert>;

	const { connections, defaults, catalog } = providers;
	const liveListingTypes = new Set(
		catalog.types.filter((providerType) => providerType.supports_live_model_listing).map((providerType) => providerType.provider_type),
	);
	const chooseConnection = (role: ProviderRole, connectionId: string) => {
		const otherSelections = withoutRole(selections, role);
		onSelectionsChange(connectionId ? { ...otherSelections, [role]: { connection_id: connectionId, model: '' } } : otherSelections);
	};
	const chooseModel = (role: ProviderRole, model: string) => {
		const selection = selections[role];
		if (selection) onSelectionsChange({ ...selections, [role]: { ...selection, model } });
	};

	return (
		<div className="provider-pickers">
			{PROVIDER_ROLES.map((role) => {
				const selection = selections[role];
				const selectId = `run-provider-${role}`;
				const selectedConnection = connections.find((connection) => connection.connection_id === selection?.connection_id);
				return (
					<div key={role} className="provider-picker">
						<label className="field-label" htmlFor={selectId}>
							{ROLE_LABELS[role]}
							{OPTIONAL_ROLES.has(role) && <span className="tag">Optional</span>}
						</label>
						<select
							id={selectId}
							className="select-input"
							value={selection?.connection_id ?? DEFAULT_OPTION_VALUE}
							onChange={(event) => chooseConnection(role, event.target.value)}
						>
							<option value={DEFAULT_OPTION_VALUE}>Default ({defaultLabel(role, defaults, connections)})</option>
							{connectionsForRole(role, connections).map((connection) => (
								<option key={connection.connection_id} value={connection.connection_id}>
									{connectionLabel(role, connection)}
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
								supportsLiveListing={Boolean(selectedConnection && liveListingTypes.has(selectedConnection.provider_type))}
								onChange={(model) => chooseModel(role, model)}
							/>
						)}
						{role === 'embedding' && selection && <p className="hint">{EMBEDDING_CHANGE_WARNING}</p>}
					</div>
				);
			})}
		</div>
	);
}
