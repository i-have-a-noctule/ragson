import { useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import type { InfrastructureState } from '@/hooks/useInfrastructure';
import { activeConnectionOf, connectionsForKind } from '@/lib/infrastructure/catalog';
import {
	INFRASTRUCTURE_KINDS,
	type InfrastructureConnectionView,
	type InfrastructureKind,
} from '@/lib/infrastructure/schemas';
import { DatabaseSwitchDialog } from './DatabaseSwitchDialog';
import { InfrastructureConnectionCard } from './InfrastructureConnectionCard';
import { InfrastructureConnectionForm } from './InfrastructureConnectionForm';
import { InfrastructureKindBlock } from './InfrastructureKindBlock';
import { SupportedVersions } from './SupportedVersions';

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON = 'Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in rag-frontend to make changes.';

type ReadyInfrastructureState = Extract<InfrastructureState, { status: 'ready' }>;
type FormTarget = { connection: InfrastructureConnectionView | null; kind: InfrastructureKind | null } | null;

function InfrastructureSkeleton() {
	return (
		<div className="skeleton-lines" aria-busy="true">
			<span className="skeleton skeleton-node" />
			<span className="skeleton skeleton-node" />
			<span className="skeleton skeleton-node" />
		</div>
	);
}

interface ReadyInfrastructureProps {
	state: ReadyInfrastructureState;
	onAdd: (kind: InfrastructureKind) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	onChanged: () => void;
}

function ReadyInfrastructure({ state, onAdd, onEdit, onDatabaseSwitch, onChanged }: ReadyInfrastructureProps) {
	const { catalog, connections, defaults, databaseCopy } = state;
	const canWrite = catalog.admin_token_configured;
	const typesByName = new Map(
		catalog.types.map((infrastructureType) => [infrastructureType.infrastructure_type, infrastructureType]),
	);
	const connectionsGroupedByKind = INFRASTRUCTURE_KINDS.flatMap((kind) => connectionsForKind(connections, kind));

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

			{INFRASTRUCTURE_KINDS.map((kind) => (
				<InfrastructureKindBlock
					key={kind}
					kind={kind}
					connections={connections}
					defaults={defaults}
					databaseCopy={databaseCopy}
					canWrite={canWrite}
					writeDisabledReason={READ_ONLY_REASON}
					onAdd={onAdd}
					onDatabaseSwitch={onDatabaseSwitch}
					onChanged={onChanged}
				/>
			))}

			<SupportedVersions infrastructureTypes={catalog.types} />

			<section className="block" aria-labelledby="infrastructure-connections-title">
				<h2 className="panel-title" id="infrastructure-connections-title">
					Connections
				</h2>
				<div className="connection-list">
					{connectionsGroupedByKind.map((connection) => (
						<InfrastructureConnectionCard
							key={connection.connection_id}
							connection={connection}
							infrastructureType={typesByName.get(connection.infrastructure_type)}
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

interface InfrastructureSectionProps {
	infrastructure: { state: InfrastructureState; refresh: () => Promise<void> };
}

export function InfrastructureSection({ infrastructure }: InfrastructureSectionProps) {
	const [formTarget, setFormTarget] = useState<FormTarget>(null);
	const [databaseSwitchTarget, setDatabaseSwitchTarget] = useState<InfrastructureConnectionView | null>(null);
	const { state } = infrastructure;
	const refresh = () => void infrastructure.refresh();
	const currentDatabase = state.status === 'ready' ? activeConnectionOf(state.connections, 'database') : null;

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="infrastructure-title">
				<h1 className="display" id="infrastructure-title">
					Infrastructure
				</h1>
				<p className="subhead">
					Where knowledge bases, run history and the concept graph live. Each kind keeps one active connection:
					switching the vector store re-ingests the knowledge bases, and the graph store is optional.
				</p>
			</section>

			{state.status === 'loading' && <InfrastructureSkeleton />}
			{state.status === 'failed' && (
				<Alert>
					<span>{state.message}</span>
					<button type="button" className="text-btn" onClick={refresh}>
						Try again
					</button>
				</Alert>
			)}
			{state.status === 'ready' && (
				<>
					<ReadyInfrastructure
						state={state}
						onAdd={(kind) => setFormTarget({ connection: null, kind })}
						onEdit={(connection) => setFormTarget({ connection, kind: connection.kind })}
						onDatabaseSwitch={setDatabaseSwitchTarget}
						onChanged={refresh}
					/>
					<InfrastructureConnectionForm
						isOpen={formTarget !== null}
						infrastructureTypes={state.catalog.types}
						connection={formTarget?.connection ?? null}
						initialKind={formTarget?.kind ?? null}
						secretsStorageAvailable={state.catalog.secrets_storage_available}
						onClose={() => setFormTarget(null)}
						onSaved={() => {
							setFormTarget(null);
							refresh();
						}}
					/>
					<DatabaseSwitchDialog
						target={databaseSwitchTarget}
						currentName={currentDatabase?.display_name ?? 'the current database'}
						onClose={() => setDatabaseSwitchTarget(null)}
						onSwitched={() => {
							setDatabaseSwitchTarget(null);
							refresh();
						}}
					/>
				</>
			)}
		</div>
	);
}
