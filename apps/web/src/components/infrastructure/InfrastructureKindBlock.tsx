import { Plus } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '@/components/providers/StatusBadge';
import { Alert } from '@/components/shared/Alert';
import { messageOf, updateInfrastructureDefaults } from '@/lib/api';
import { activeConnectionOf, connectionsForKind } from '@/lib/infrastructure/catalog';
import {
	DEFAULT_SOURCE_LABELS,
	type DatabaseCopyStatus,
	type InfrastructureConnectionView,
	type InfrastructureDefaultsView,
	type InfrastructureKind,
	KIND_LABELS,
} from '@/lib/infrastructure/schemas';

const REINDEX_CONFIRMATION = 'Knowledge bases will be re-ingested in the new store. Continue?';
const DATABASE_RESET_CONFIRMATION = 'Switch back to the default app database? Run history is not copied.';
const REINDEX_STARTED_HINT = 'Re-ingesting knowledge bases in the background. Check Chunking for progress.';
const GRAPH_DISABLED_NOTE =
	'Not configured. The knowledge graph strategy and agentic link following are disabled until a Neo4j connection is added.';

interface InfrastructureKindBlockProps {
	kind: InfrastructureKind;
	connections: InfrastructureConnectionView[];
	defaults: InfrastructureDefaultsView;
	databaseCopy: DatabaseCopyStatus | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onAdd: (kind: InfrastructureKind) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	onChanged: () => void;
}

const RESET_CONFIRMATIONS: Partial<Record<InfrastructureKind, string>> = {
	vector_store: REINDEX_CONFIRMATION,
	database: DATABASE_RESET_CONFIRMATION,
};

function describeCopy(databaseCopy: DatabaseCopyStatus): string {
	if (databaseCopy.state === 'running') return 'Copy running';
	if (databaseCopy.state === 'failed') return `Copy failed: ${databaseCopy.error ?? 'unknown error'}`;
	return `Copy finished · ${databaseCopy.executions_copied} runs, ${databaseCopy.datasets_copied} datasets, ${databaseCopy.experiments_copied} experiments`;
}

export function InfrastructureKindBlock({
	kind,
	connections,
	defaults,
	databaseCopy,
	canWrite,
	writeDisabledReason,
	onAdd,
	onDatabaseSwitch,
	onChanged,
}: InfrastructureKindBlockProps) {
	const kindConnections = connectionsForKind(connections, kind);
	const activeConnection = activeConnectionOf(connections, kind);
	const selectableConnections = kindConnections.filter(
		(connection) => !connection.active && connection.status.state !== 'locked',
	);
	const [chosenConnectionId, setChosenConnectionId] = useState('');
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [hint, setHint] = useState<string | null>(null);
	const chosenConnection = selectableConnections.find((connection) => connection.connection_id === chosenConnectionId);
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const titleId = `infrastructure-kind-${kind}`;

	const applyDefault = async (connectionId: string | null) => {
		setIsSaving(true);
		setError(null);
		try {
			const change = await updateInfrastructureDefaults({ [kind]: connectionId });
			setHint(change.vector_store_reindex_started ? REINDEX_STARTED_HINT : null);
			setChosenConnectionId('');
			onChanged();
		} catch (saveError) {
			setError(messageOf(saveError, 'The active connection could not be changed.'));
		} finally {
			setIsSaving(false);
		}
	};

	const makeActive = () => {
		if (!chosenConnection) return;
		if (kind === 'database') {
			onDatabaseSwitch(chosenConnection);
			return;
		}
		const isConfirmed = kind !== 'vector_store' || window.confirm(REINDEX_CONFIRMATION);
		if (isConfirmed) void applyDefault(chosenConnection.connection_id);
	};

	const resetToDefault = () => {
		const confirmation = RESET_CONFIRMATIONS[kind];
		const isConfirmed = confirmation === undefined || window.confirm(confirmation);
		if (isConfirmed) void applyDefault(null);
	};

	return (
		<section className="block" aria-labelledby={titleId}>
			<div className="connections-head">
				<div className="block-head">
					<h2 className="panel-title" id={titleId}>
						{KIND_LABELS[kind]}
					</h2>
					{activeConnection ? (
						<p className="hint">
							Active: {activeConnection.display_name} · {DEFAULT_SOURCE_LABELS[defaults.sources[kind]]}
						</p>
					) : (
						<p className="hint">{GRAPH_DISABLED_NOTE}</p>
					)}
				</div>
				<button type="button" className="btn btn-link" disabled={!canWrite} title={writeTitle} onClick={() => onAdd(kind)}>
					<Plus size={14} aria-hidden="true" />
					Add connection
				</button>
			</div>
			{activeConnection && (
				<div className="tags">
					<StatusBadge state={activeConnection.status.state} />
					{kind === 'database' && databaseCopy && <span className="hint">{describeCopy(databaseCopy)}</span>}
				</div>
			)}
			{selectableConnections.length > 0 && (
				<div className="history-toolbar">
					<label className="sr-only" htmlFor={`${titleId}-select`}>
						Another {KIND_LABELS[kind].toLowerCase()} connection
					</label>
					<select
						id={`${titleId}-select`}
						className="select-input"
						value={chosenConnectionId}
						disabled={!canWrite || isSaving}
						onChange={(event) => setChosenConnectionId(event.target.value)}
					>
						<option value="">Select another connection</option>
						{selectableConnections.map((connection) => (
							<option key={connection.connection_id} value={connection.connection_id}>
								{connection.display_name}
							</option>
						))}
					</select>
					<button
						type="button"
						className="btn btn-quiet"
						disabled={!canWrite || isSaving || !chosenConnection}
						title={writeTitle}
						aria-busy={isSaving || undefined}
						onClick={makeActive}
					>
						Make active
					</button>
				</div>
			)}
			{defaults.sources[kind] === 'user' && (
				<button type="button" className="text-btn" disabled={!canWrite || isSaving} title={writeTitle} onClick={resetToDefault}>
					Use environment default
				</button>
			)}
			{hint && <p className="hint">{hint}</p>}
			{error && <Alert>{error}</Alert>}
		</section>
	);
}
