import { Fragment, useState } from "react";
import { StatusBadge } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatMs } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	useDeleteInfrastructureConnection,
	useTestInfrastructureConnection,
	useUpdateInfrastructureDefaults,
} from "../api/infrastructure-mutations";
import {
	DEFAULT_SOURCE_LABELS,
	describeCopy,
	describeReadOnlySource,
	KIND_LABELS,
	versionLabel,
} from "../model/infrastructure-catalog";
import {
	KIND_CONTENTS,
	SOURCE_LABELS,
} from "../model/infrastructure-inventory";
import type {
	DatabaseCopyStatus,
	InfrastructureConnectionView,
	InfrastructureDefaultsView,
	InfrastructureKind,
	InfrastructureTypeView,
} from "../model/infrastructure-types";

const REINDEX_NOTE = "Knowledge bases will be re-ingested in the new store.";
const DATABASE_RESET_NOTE =
	"Run history is not copied to the default app database.";
const REINDEX_STARTED_HINT =
	"Re-ingesting knowledge bases in the background. Check Knowledge bases for progress.";
const ACTIVE_DELETE_REASON = "Activate another connection first";

const RESET_CONFIRMATIONS: Partial<Record<InfrastructureKind, string>> = {
	vector_store: REINDEX_NOTE,
	database: DATABASE_RESET_NOTE,
};

interface InfrastructureInspectorProps {
	connection: InfrastructureConnectionView;
	infrastructureType: InfrastructureTypeView | undefined;
	activeConnection: InfrastructureConnectionView | null;
	defaults: InfrastructureDefaultsView;
	databaseCopy: DatabaseCopyStatus | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
	onDeleted: () => void;
}

function CheckOutcome({
	connection,
}: {
	connection: InfrastructureConnectionView;
}) {
	const [check] = connection.status.checks;
	if (check?.error) return <p className="row-error">{check.error}</p>;
	if (connection.status.state === "ok" && check?.latency_ms != null)
		return (
			<span className="hint">Reachable in {formatMs(check.latency_ms)}</span>
		);
	return null;
}

interface SlotControlsProps {
	connection: InfrastructureConnectionView;
	activeConnection: InfrastructureConnectionView | null;
	defaults: InfrastructureDefaultsView;
	databaseCopy: DatabaseCopyStatus | null;
	canWrite: boolean;
	writeDisabledReason: string;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
}

function SlotControls({
	connection,
	activeConnection,
	defaults,
	databaseCopy,
	canWrite,
	writeDisabledReason,
	onDatabaseSwitch,
}: SlotControlsProps) {
	const updateDefaults = useUpdateInfrastructureDefaults();
	const [error, setError] = useState<string | null>(null);
	const [hint, setHint] = useState<string | null>(null);
	const { kind } = connection;
	const kindLabel = KIND_LABELS[kind].toLowerCase();
	const isSaving = updateDefaults.isPending;
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const isLocked = connection.status.state === "locked";
	const resetNote = RESET_CONFIRMATIONS[kind];

	const applyDefault = async (connectionId: string | null) => {
		setError(null);
		try {
			const change = await updateDefaults.mutateAsync({
				active: { [kind]: connectionId },
			});
			setHint(
				change.vector_store_reindex_started ? REINDEX_STARTED_HINT : null,
			);
		} catch (saveError) {
			setError(
				messageOf(saveError, "The active connection could not be changed."),
			);
		}
	};

	const makeActiveDisabled = !canWrite || isSaving || isLocked;

	return (
		<>
			{connection.active ? (
				<div className="inspector-status">
					<span>Active {kindLabel}</span>
					<span className="tag">
						{DEFAULT_SOURCE_LABELS[defaults.sources[kind]]}
					</span>
				</div>
			) : (
				<p className="muted">
					Standby.{" "}
					{activeConnection
						? `${activeConnection.display_name} is the active ${kindLabel}.`
						: `No ${kindLabel} is active.`}
				</p>
			)}
			<p className="hint">{KIND_CONTENTS[kind]}</p>
			{kind === "database" && connection.active && databaseCopy && (
				<p className="inspector-note">{describeCopy(databaseCopy)}</p>
			)}
			<div className="inspector-actions">
				{!connection.active && kind === "vector_store" && (
					<ConfirmButton
						label="Make active"
						confirmLabel="Re-ingest and switch"
						confirmNote={REINDEX_NOTE}
						disabled={makeActiveDisabled}
						title={writeTitle}
						onConfirm={() => applyDefault(connection.connection_id)}
					/>
				)}
				{!connection.active && kind !== "vector_store" && (
					<button
						type="button"
						className="btn btn-quiet"
						disabled={makeActiveDisabled}
						title={writeTitle}
						aria-busy={isSaving || undefined}
						onClick={() =>
							kind === "database"
								? onDatabaseSwitch(connection)
								: void applyDefault(connection.connection_id)
						}
					>
						Make active
					</button>
				)}
				{connection.active &&
					defaults.sources[kind] === "user" &&
					(resetNote ? (
						<ConfirmButton
							label="Use environment default"
							confirmLabel="Switch back"
							confirmNote={resetNote}
							className="text-btn"
							disabled={!canWrite || isSaving}
							title={writeTitle}
							onConfirm={() => applyDefault(null)}
						/>
					) : (
						<button
							type="button"
							className="text-btn"
							disabled={!canWrite || isSaving}
							title={writeTitle}
							onClick={() => void applyDefault(null)}
						>
							Use environment default
						</button>
					))}
			</div>
			{hint && (
				<p className="hint" role="status">
					{hint}
				</p>
			)}
			{error && <Alert>{error}</Alert>}
		</>
	);
}

function ConnectionFacts({
	connection,
	infrastructureType,
}: {
	connection: InfrastructureConnectionView;
	infrastructureType: InfrastructureTypeView | undefined;
}) {
	const labelsByField = new Map(
		infrastructureType?.credential_fields.map((field) => [
			field.name,
			field.label,
		]),
	);
	const fields = [
		...Object.entries(connection.settings),
		...Object.entries(connection.secret_hints),
	];
	return (
		<dl className="inspector-facts">
			<dt>Type</dt>
			<dd>{connection.type_display_name}</dd>
			{infrastructureType && (
				<>
					<dt>Needs</dt>
					<dd>{versionLabel(infrastructureType)}</dd>
				</>
			)}
			<dt>Id</dt>
			<dd>
				<code>{connection.connection_id}</code>
			</dd>
			{fields.map(([fieldName, fieldValue]) => (
				<Fragment key={fieldName}>
					<dt>{labelsByField.get(fieldName) ?? fieldName}</dt>
					<dd>
						<code>{fieldValue}</code>
					</dd>
				</Fragment>
			))}
		</dl>
	);
}

export function InfrastructureInspector({
	connection,
	infrastructureType,
	activeConnection,
	defaults,
	databaseCopy,
	canWrite,
	writeDisabledReason,
	onEdit,
	onDatabaseSwitch,
	onDeleted,
}: InfrastructureInspectorProps) {
	const testConnection = useTestInfrastructureConnection();
	const removeConnection = useDeleteInfrastructureConnection();
	const [error, setError] = useState<string | null>(null);
	const isTesting = testConnection.isPending;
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
		setError(null);
		try {
			await removeConnection.mutateAsync(connection.connection_id);
			onDeleted();
		} catch (deleteError) {
			setError(messageOf(deleteError, "The connection could not be deleted."));
		}
	};

	return (
		<section className="resource-inspector" aria-labelledby="inspector-title">
			<header className="inspector-head">
				<div className="inspector-title">
					<span className="inspector-eyebrow">
						{KIND_LABELS[connection.kind]} · {SOURCE_LABELS[connection.source]}
					</span>
					<h1 className="display" id="inspector-title">
						{connection.display_name}
					</h1>
					<div className="inspector-status">
						<StatusBadge state={connection.status.state} />
						{connection.status.checked_at && (
							<span className="hint">
								Checked {formatDateTime(connection.status.checked_at)}
							</span>
						)}
						<CheckOutcome connection={connection} />
					</div>
				</div>
				<div className="inspector-actions">
					{connection.editable && (
						<>
							<ConfirmButton
								label="Delete"
								confirmLabel="Delete for good"
								className="text-btn"
								disabled={!canWrite || connection.active}
								title={connection.active ? ACTIVE_DELETE_REASON : writeTitle}
								onConfirm={deleteConnection}
							/>
							<button
								type="button"
								className="btn btn-quiet"
								disabled={!canWrite}
								title={writeTitle}
								onClick={() => onEdit(connection)}
							>
								Edit
							</button>
						</>
					)}
					<button
						type="button"
						className="btn btn-quiet"
						disabled={!canWrite || isTesting || isLocked}
						title={writeTitle}
						aria-busy={isTesting || undefined}
						onClick={() => void runTest()}
					>
						{isTesting ? "Testing" : "Test connection"}
					</button>
				</div>
			</header>

			{isLocked && (
				<Alert announces={false}>
					Its secrets are encrypted with a key the backend no longer has. Set
					PROVIDER_SECRETS_MASTER_KEYS or edit it to enter them again.
				</Alert>
			)}
			{error && <Alert>{error}</Alert>}

			<div className="inspector-grid">
				<section className="inspector-card" aria-labelledby="slot-title">
					<h2 className="inspector-card-title" id="slot-title">
						{KIND_LABELS[connection.kind]}
					</h2>
					<SlotControls
						connection={connection}
						activeConnection={activeConnection}
						defaults={defaults}
						databaseCopy={databaseCopy}
						canWrite={canWrite}
						writeDisabledReason={writeDisabledReason}
						onDatabaseSwitch={onDatabaseSwitch}
					/>
				</section>
				<section className="inspector-card" aria-labelledby="connection-title">
					<h2 className="inspector-card-title" id="connection-title">
						Connection
					</h2>
					<ConnectionFacts
						connection={connection}
						infrastructureType={infrastructureType}
					/>
					{!connection.editable && (
						<p className="inspector-note">
							{describeReadOnlySource(connection, infrastructureType)}
						</p>
					)}
				</section>
			</div>
		</section>
	);
}
