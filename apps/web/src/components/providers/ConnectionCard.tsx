import { Fragment, useState } from 'react';
import { Alert } from '@/components/shared/Alert';
import { deleteProviderConnection, messageOf, testProviderConnection } from '@/lib/api';
import { formatDateTime, formatMs } from '@/lib/format';
import { type ProviderConnectionView, type ProviderTypeView, ROLE_LABELS } from '@/lib/providers/schemas';
import { StatusBadge } from './StatusBadge';

const SOURCE_LABELS = { environment: 'env', user: 'ui', builtin: 'builtin' } as const;

interface ConnectionCardProps {
	connection: ProviderConnectionView;
	providerType: ProviderTypeView | undefined;
	canWrite: boolean;
	writeDisabledReason: string;
	onEdit: (connection: ProviderConnectionView) => void;
	onChanged: () => void;
}

function readOnlyNote(connection: ProviderConnectionView, providerType: ProviderTypeView | undefined): string {
	if (connection.source === 'builtin') return 'Always available. Download its models from the Models list above.';
	const variables = providerType?.environment_variables.join(', ');
	return variables ? `Configured from environment variables: ${variables}` : 'Configured from environment variables.';
}

function CapabilityChecks({ connection }: { connection: ProviderConnectionView }) {
	const checksByCapability = new Map(connection.status.checks.map((check) => [check.check_name, check]));
	return (
		<ul className="connection-checks">
			{connection.enabled_capabilities.map((capability) => {
				const check = checksByCapability.get(capability);
				const outcome = check ? (check.succeeded ? 'passed' : 'failed') : 'unchecked';
				return (
					<li key={capability} data-outcome={outcome}>
						<span className="tag">{capability}</span>
						{check?.succeeded && <span className="hint">{check.latency_ms !== null ? formatMs(check.latency_ms) : 'reachable'}</span>}
						{check && !check.succeeded && <span className="row-error">{check.error}</span>}
					</li>
				);
			})}
		</ul>
	);
}

export function ConnectionCard({
	connection,
	providerType,
	canWrite,
	writeDisabledReason,
	onEdit,
	onChanged,
}: ConnectionCardProps) {
	const [isTesting, setIsTesting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const isLocked = connection.status.state === 'locked';

	const runTest = async () => {
		setIsTesting(true);
		setError(null);
		try {
			await testProviderConnection(connection.connection_id);
			onChanged();
		} catch (testError) {
			setError(messageOf(testError, 'The test could not run.'));
		} finally {
			setIsTesting(false);
		}
	};

	const remove = async () => {
		const isConfirmed = window.confirm(`Delete ${connection.display_name}? Role defaults that use it are cleared.`);
		if (!isConfirmed) return;
		try {
			await deleteProviderConnection(connection.connection_id);
			onChanged();
		} catch (deleteError) {
			setError(messageOf(deleteError, 'The connection could not be deleted.'));
		}
	};

	const secretHints = Object.entries(connection.secret_hints);
	const settings = Object.entries(connection.settings);
	return (
		<article className="parameter-card connection-card" aria-labelledby={`connection-${connection.connection_id}`}>
			<div className="parameter-card-head">
				<h3 className="block-title" id={`connection-${connection.connection_id}`}>
					{connection.display_name}
				</h3>
				<span className="tag tag-default">{SOURCE_LABELS[connection.source]}</span>
				<StatusBadge state={connection.status.state} />
				{connection.status.checked_at && (
					<span className="hint">checked {formatDateTime(connection.status.checked_at)}</span>
				)}
			</div>
			<p className="hint">
				{connection.provider_display_name} · <code>{connection.connection_id}</code>
			</p>
			{connection.default_for_roles.length > 0 && (
				<div className="tags" aria-label="Default for">
					{connection.default_for_roles.map((role) => (
						<span key={role} className="index-chip">
							default {ROLE_LABELS[role]}
						</span>
					))}
				</div>
			)}
			<CapabilityChecks connection={connection} />
			{(settings.length > 0 || secretHints.length > 0) && (
				<dl className="kv">
					{settings.map(([fieldName, fieldValue]) => (
						<Fragment key={fieldName}>
							<dt>{fieldName}</dt>
							<dd>{fieldValue}</dd>
						</Fragment>
					))}
					{secretHints.map(([fieldName, hint]) => (
						<Fragment key={fieldName}>
							<dt>{fieldName}</dt>
							<dd>{hint}</dd>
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
					title={canWrite ? undefined : writeDisabledReason}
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
							title={canWrite ? undefined : writeDisabledReason}
							onClick={() => onEdit(connection)}
						>
							Edit
						</button>
						<button
							type="button"
							className="btn btn-quiet"
							disabled={!canWrite}
							title={canWrite ? undefined : writeDisabledReason}
							onClick={() => void remove()}
						>
							Delete
						</button>
					</>
				)}
			</div>
			{!connection.editable && <p className="hint">{readOnlyNote(connection, providerType)}</p>}
		</article>
	);
}
