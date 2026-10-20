import { Fragment, useState } from "react";
import { StatusBadge } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatMs } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	useDeleteInfrastructureConnection,
	useTestInfrastructureConnection,
} from "../api/infrastructure-mutations";
import { describeReadOnlySource } from "../model/infrastructure-catalog";
import type {
	InfrastructureConnectionView,
	InfrastructureTypeView,
} from "../model/infrastructure-types";

const SOURCE_LABELS = {
	environment: "env",
	user: "ui",
	builtin: "builtin",
} as const;
const ACTIVE_DELETE_REASON = "Activate another connection first";

interface InfrastructureConnectionCardProps {
	connection: InfrastructureConnectionView;
	infrastructureType: InfrastructureTypeView | undefined;
	canWrite: boolean;
	writeDisabledReason: string;
	onEdit: (connection: InfrastructureConnectionView) => void;
}

function CheckOutcome({
	connection,
}: {
	connection: InfrastructureConnectionView;
}) {
	const { status } = connection;
	const [check] = status.checks;
	if (check?.error) return <p className="row-error">{check.error}</p>;
	if (status.state === "ok" && check?.latency_ms != null)
		return <p className="hint">Reachable in {formatMs(check.latency_ms)}</p>;
	return null;
}

export function InfrastructureConnectionCard({
	connection,
	infrastructureType,
	canWrite,
	writeDisabledReason,
	onEdit,
}: InfrastructureConnectionCardProps) {
	const testConnection = useTestInfrastructureConnection();
	const removeConnection = useDeleteInfrastructureConnection();
	const isTesting = testConnection.isPending;
	const [error, setError] = useState<string | null>(null);
	const isLocked = connection.status.state === "locked";
	const writeTitle = canWrite ? undefined : writeDisabledReason;

	const runTest = async () => {
		setError(null);
		try {
			await testConnection.mutateAsync(connection.connection_id);
		} catch (testError) {
			setError(messageOf(testError, "The test could not run."));
		}
	};

	const deleteConnection = async () => {
		try {
			await removeConnection.mutateAsync(connection.connection_id);
		} catch (deleteError) {
			setError(messageOf(deleteError, "The connection could not be deleted."));
		}
	};

	const settingEntries = Object.entries(connection.settings);
	const secretHintEntries = Object.entries(connection.secret_hints);
	return (
		<article
			className="parameter-card connection-card"
			aria-labelledby={`infrastructure-${connection.connection_id}`}
		>
			<div className="parameter-card-head">
				<h3
					className="block-title"
					id={`infrastructure-${connection.connection_id}`}
				>
					{connection.display_name}
				</h3>
				<span className="tag tag-default">
					{SOURCE_LABELS[connection.source]}
				</span>
				{connection.active && <span className="index-chip">active</span>}
				<StatusBadge state={connection.status.state} />
				{connection.status.checked_at && (
					<span className="hint">
						checked {formatDateTime(connection.status.checked_at)}
					</span>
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
					{[...settingEntries, ...secretHintEntries].map(
						([fieldName, fieldValue]) => (
							<Fragment key={fieldName}>
								<dt>{fieldName}</dt>
								<dd>{fieldValue}</dd>
							</Fragment>
						),
					)}
				</dl>
			)}
			{isLocked && (
				<Alert announces={false}>
					Its secrets are encrypted with a key the backend no longer has. Set
					PROVIDER_SECRETS_MASTER_KEYS or edit it to enter them again.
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
					{isTesting ? "Testing" : "Test"}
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
						<ConfirmButton
							label="Delete"
							confirmLabel="Delete for good"
							disabled={!canWrite || connection.active}
							title={connection.active ? ACTIVE_DELETE_REASON : writeTitle}
							onConfirm={deleteConnection}
						/>
					</>
				)}
			</div>
			{!connection.editable && (
				<p className="hint">
					{describeReadOnlySource(connection, infrastructureType)}
				</p>
			)}
		</article>
	);
}
