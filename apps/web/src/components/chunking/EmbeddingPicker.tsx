import { ModelCombobox } from '@/components/providers/ModelCombobox';
import type { ProvidersState } from '@/hooks/useProviders';
import type { ProviderSelection } from '@/lib/providers/schemas';

const SERVER_DEFAULT_VALUE = '';

interface EmbeddingPickerProps {
	providers: ProvidersState;
	selection: ProviderSelection | null;
	onSelectionChange: (selection: ProviderSelection | null) => void;
}

export function EmbeddingPicker({ providers, selection, onSelectionChange }: EmbeddingPickerProps) {
	if (providers.status !== 'ready') return null;
	const embeddingConnections = providers.connections.filter((connection) =>
		connection.enabled_capabilities.includes('embedding'),
	);
	const selectedConnection = embeddingConnections.find(
		(connection) => connection.connection_id === selection?.connection_id,
	);
	const supportsLiveListing = Boolean(
		selectedConnection &&
			providers.catalog.types.find((providerType) => providerType.provider_type === selectedConnection.provider_type)
				?.supports_live_model_listing,
	);
	return (
		<div className="parameter-grid">
			<div className="field">
				<label className="field-label" htmlFor="index-embedding-connection">
					Embedding
				</label>
				<select
					id="index-embedding-connection"
					className="select-input"
					value={selection?.connection_id ?? SERVER_DEFAULT_VALUE}
					onChange={(event) =>
						onSelectionChange(event.target.value ? { connection_id: event.target.value, model: '' } : null)
					}
				>
					<option value={SERVER_DEFAULT_VALUE}>Server default</option>
					{embeddingConnections.map((connection) => (
						<option key={connection.connection_id} value={connection.connection_id}>
							{connection.display_name}
						</option>
					))}
				</select>
			</div>
			{selection && (
				<ModelCombobox
					key={selection.connection_id}
					id="index-embedding-model"
					label="Embedding model"
					connectionId={selection.connection_id}
					capability="embedding"
					value={selection.model}
					supportsLiveListing={supportsLiveListing}
					onChange={(model) => onSelectionChange({ ...selection, model })}
				/>
			)}
		</div>
	);
}
