import { useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { useLocalModels } from '@/hooks/useLocalModels';
import type { LocalModelsState } from '@/hooks/useLocalModels';
import type { ProvidersState } from '@/hooks/useProviders';
import type { ProviderConnectionView } from '@/lib/providers/schemas';
import { ConnectionCard } from './ConnectionCard';
import { ConnectionForm } from './ConnectionForm';
import { ModelCatalog } from './ModelCatalog';

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON = 'Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in rag-frontend to make changes.';

type ReadyProvidersState = Extract<ProvidersState, { status: 'ready' }>;
type FormTarget = { connection: ProviderConnectionView | null } | null;

function ProvidersSkeleton() {
	return (
		<div className="skeleton-lines" aria-busy="true">
			<span className="skeleton skeleton-node" />
			<span className="skeleton skeleton-node" />
		</div>
	);
}

interface ReadyProvidersProps {
	state: ReadyProvidersState;
	localModels: LocalModelsState;
	onEdit: (connection: ProviderConnectionView) => void;
	onAdd: () => void;
	onChanged: () => void;
}

function ReadyProviders({ state, localModels, onEdit, onAdd, onChanged }: ReadyProvidersProps) {
	const { catalog, connections, defaults } = state;
	const canWrite = catalog.admin_token_configured;
	const typesByName = new Map(catalog.types.map((providerType) => [providerType.provider_type, providerType]));

	return (
		<>
			{!catalog.secrets_storage_available && (
				<Alert announces={false}>
					<span>
						Secrets entered here are disabled. Set PROVIDER_SECRETS_MASTER_KEYS in rag-backend to store them encrypted.
						Generate a key with:
					</span>
					<code>{KEY_GENERATION_COMMAND}</code>
				</Alert>
			)}
			{!canWrite && <Alert announces={false}>Read-only. {READ_ONLY_REASON}</Alert>}

			<ModelCatalog
				connections={connections}
				defaults={defaults}
				localModels={localModels}
				canWrite={canWrite}
				writeDisabledReason={READ_ONLY_REASON}
				onAddConnection={onAdd}
				onChanged={onChanged}
			/>

			<section className="block" aria-labelledby="connections-title">
				<h2 className="panel-title" id="connections-title">
					Connections
				</h2>
				<div className="connection-list">
					{connections.map((connection) => (
						<ConnectionCard
							key={connection.connection_id}
							connection={connection}
							providerType={typesByName.get(connection.provider_type)}
							canWrite={canWrite}
							writeDisabledReason={READ_ONLY_REASON}
							onEdit={onEdit}
							onChanged={onChanged}
						/>
					))}
				</div>
			</section>
		</>
	);
}

interface ProvidersSectionProps {
	providers: { state: ProvidersState; refresh: () => Promise<void> };
}

export function ProvidersSection({ providers }: ProvidersSectionProps) {
	const localModels = useLocalModels();
	const [formTarget, setFormTarget] = useState<FormTarget>(null);

	const refreshAll = () => {
		void providers.refresh();
		void localModels.refresh();
	};

	const { state } = providers;
	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="providers-title">
				<h1 className="display" id="providers-title">
					Providers
				</h1>
				<p className="subhead">
					Every model your connections offer, what it does and which role uses it by default. A run can pick its own
					model for any role; these defaults fill in the rest. Connections from environment variables are read-only;
					the ones added here keep their secrets encrypted in the backend.
				</p>
			</section>

			{state.status === 'loading' && <ProvidersSkeleton />}
			{state.status === 'failed' && (
				<Alert>
					<span>{state.message}</span>
					<button type="button" className="text-btn" onClick={() => void providers.refresh()}>
						Try again
					</button>
				</Alert>
			)}
			{state.status === 'ready' && (
				<>
					<ReadyProviders
						state={state}
						localModels={localModels.state}
						onEdit={(connection) => setFormTarget({ connection })}
						onAdd={() => setFormTarget({ connection: null })}
						onChanged={refreshAll}
					/>
					<ConnectionForm
						isOpen={formTarget !== null}
						providerTypes={state.catalog.types}
						connection={formTarget?.connection ?? null}
						secretsStorageAvailable={state.catalog.secrets_storage_available}
						onClose={() => setFormTarget(null)}
						onSaved={() => {
							setFormTarget(null);
							refreshAll();
						}}
					/>
				</>
			)}
		</div>
	);
}
