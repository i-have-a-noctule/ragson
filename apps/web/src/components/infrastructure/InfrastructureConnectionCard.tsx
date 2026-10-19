import { Fragment, useState } from 'react';
import { StatusBadge } from '@/components/providers/StatusBadge';
import { Alert } from '@/components/shared/Alert';
import { deleteInfrastructureConnection, messageOf, testInfrastructureConnection } from '@/lib/api';
import { formatDateTime, formatMs } from '@/lib/format';
import type { InfrastructureConnectionView, InfrastructureTypeView } from '@/lib/infrastructure/schemas';

const SOURCE_LABELS = { environment: 'env', user: 'ui', builtin: 'builtin' } as const;
const ACTIVE_DELETE_REASON = 'Activate another connection first';

interface InfrastructureConnectionCardProps {
	connection: InfrastructureConnectionView;
	infrastructureType: InfrastructureTypeView | undefined;
	canWrite: boolean;
	writeDisabledReason: string;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onChanged: () => void;
}

function readOnlyNote(connection: InfrastructureConnectionView, infrastructureType: InfrastructureTypeView | undefined) {
	if (connection.source === 'builtin') return 'Always available. Its settings come from the backend configuration.';
	const environmentVariables = infrastructureType?.environment_variables.join(', ');
	return environmentVariables
		? `Configured from environment variables: ${environmentVariables}`
		: 'Configured from environment variables.';
}

function CheckOutcome({ connection }: { connection: InfrastructureConnectionView }) {
	const { status } = connection;
	const [check] = status.checks;
	if (check?.error) return <p className="row-error">{check.error}</p>;
	if (status.state === 'ok' && check?.latency_ms != null) return <p className="hint">Reachable in {formatMs(check.latency_ms)}</p>;
	return null;
}

export function InfrastructureConnectionCard({
	connection,
	infrastructureType,
	canWrite,
	writeDisabledReason,
	onEdit,
	onChanged,
}: InfrastructureConnectionCardProps) {
	const [isTesting, setIsTesting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const isLocked = connection.status.state === 'locked';
	const writeTitle = canWrite ? undefined : writeDisabledReason;

	const runTest = async () => {
		setIsTesting(true);
		setError(null);
		try {
			await testInfrastructureConnection(connection.connection_id);
			onChanged();
		} catch (testError) {
			setError(messageOf(testError, 'The test could not run.'));
		} finally {
			setIsTesting(false);
		}
	};

	const deleteConnection = async () => {
		const isConfirmed = window.confirm(`Delete ${connection.display_name}?`);
		if (!isConfirmed) return;
		try {
			await deleteInfrastructureConnection(connection.connection_id);
			onChanged();
		} catch (deleteError) {
			setError(messageOf(deleteError, 'The connection could not be deleted.'));
		}
	};

	const settingEntries = Object.entries(connection.settings);
	const secretHintEntries = Object.entries(connection.secret_hints);
	return (
		<article className="parameter-card connection-card" aria-labelledby={`infrastructure-${connection.connection_id}`}>
			<div className="parameter-card-head">
				<h3 className="block-title" id={`infrastructure-${connection.connection_id}`}>
					{connection.display_name}
				</h3>
				<span className="tag tag-default">{SOURCE_LABELS[connection.source]}</span>
				{connection.active && <span className="index-chip">active</span>}
				<StatusBadge state={connection.status.state} />
				{connection.status.checked_at && (
					<span className="hint">checked {formatDateTime(connection.status.checked_at)}</span>
				)}
			</div>
			<p className="hint">
				{connection.type_display_name} · <code>{connection.connection_id}</code>
				{infrastructureType?.minimum_server_version &&
					` · ${infrastructureType.server_product} ${infrastructureType.minimum_server_version}+`}
			</p>
			<CheckOutcome connection={connection} />
			{(settingEntries.length > 0 || secretHintEntries.length > 0) && (
				<dl className="kv">
					{[...settingEntries, ...secretHintEntries].map(([fieldName, fieldValue]) => (
						<Fragment key={fieldName}>
							<dt>{fieldName}</dt>
							<dd>{fieldValue}</dd>
						</Fragment>
					))}
				</dl>
			)}
			{isLocked && (
				<Alert announces={false}>
					Its secrets are encrypted with a key the backend no longer has. Set PROVIDER_SECRETS_MASTER_KEYS or edit it
					to enter them again.
				</Alert>
			)}
			{error && <Alert>{error}</Alert>}
			<div className="history-toolbar">
				<button
					type="button"
					className="btn btn-quiet"
					disabled={!canWrite || isTesting || isLocked}
					title={writeTitle}
					aria-busy={isTesting || undefined}
					onClick={() => void runTest()}
				>
					{isTesting ? 'Testing' : 'Test'}
				</button>
				{connection.editable && (
					<>
						<button
							type="button"
							className="btn btn-quiet"
							disabled={!canWrite}
							title={writeTitle}
							onClick={() => onEdit(connection)}
						>
							Edit
						</button>
						<button
							type="button"
							className="btn btn-quiet"
							disabled={!canWrite || connection.active}
							title={connection.active ? ACTIVE_DELETE_REASON : writeTitle}
							onClick={() => void deleteConnection()}
						>
							Delete
						</button>
					</>
				)}
			</div>
			{!connection.editable && <p className="hint">{readOnlyNote(connection, infrastructureType)}</p>}
		</article>
	);
}
