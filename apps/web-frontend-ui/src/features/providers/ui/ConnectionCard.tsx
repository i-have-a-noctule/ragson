import { Fragment, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatMs } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	useDeleteProviderConnection,
	useTestProviderConnection,
} from "../api/provider-mutations";
import { describeReadOnlySource } from "../model/connection-form";
import { ROLE_LABELS } from "../model/provider-roles";
import type {
	ProviderConnectionView,
	ProviderTypeView,
} from "../model/provider-types";
import { StatusBadge } from "./StatusBadge";

const SOURCE_LABELS = {
	environment: "env",
	user: "ui",
	builtin: "builtin",
} as const;

interface ConnectionCardProps {
	connection: ProviderConnectionView;
	providerType: ProviderTypeView | undefined;
	canWrite: boolean;
	writeDisabledReason: string;
	onEdit: (connection: ProviderConnectionView) => void;
}

function CapabilityChecks({
	connection,
}: {
	connection: ProviderConnectionView;
}) {
	const checksByCapability = new Map(
		connection.status.checks.map((check) => [check.check_name, check]),
	);
	return (
		<ul className="connection-checks">
			{connection.enabled_capabilities.map((capability) => {
				const check = checksByCapability.get(capability);
				const outcome = check
					? check.succeeded
						? "passed"
						: "failed"
					: "unchecked";
				return (
					<li key={capability} data-outcome={outcome}>
						<span className="tag">{capability}</span>
						{check?.succeeded && (
							<span className="hint">
								{check.latency_ms != null
									? formatMs(check.latency_ms)
									: "reachable"}
							</span>
						)}
						{check && !check.succeeded && (
							<span className="row-error">{check.error}</span>
						)}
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
}: ConnectionCardProps) {
	const testConnection = useTestProviderConnection();
	const deleteConnection = useDeleteProviderConnection();
	const [error, setError] = useState<string | null>(null);
	const isTesting = testConnection.isPending;
	const isLocked = connection.status.state === "locked";

	const runTest = async () => {
		setError(null);
		try {
			await testConnection.mutateAsync(connection.connection_id);
		} catch (testError) {
			setError(messageOf(testError, "The test could not run."));
		}
	};

	const remove = async () => {
		try {
			await deleteConnection.mutateAsync(connection.connection_id);
		} catch (deleteError) {
			setError(messageOf(deleteError, "The connection could not be deleted."));
		}
	};

	const secretHints = Object.entries(connection.secret_hints);
	const settings = Object.entries(connection.settings);
	return (
		<article
			className="parameter-card connection-card"
			aria-labelledby={`connection-${connection.connection_id}`}
		>
			<div className="parameter-card-head">
				<h3
					className="block-title"
					id={`connection-${connection.connection_id}`}
				>
					{connection.display_name}
				</h3>
				<span className="tag tag-default">
					{SOURCE_LABELS[connection.source]}
				</span>
				<StatusBadge state={connection.status.state} />
				{connection.status.checked_at && (
					<span className="hint">
						checked {formatDateTime(connection.status.checked_at)}
					</span>
				)}
			</div>
			<p className="hint">
				{connection.provider_display_name} ·{" "}
				<code>{connection.connection_id}</code>
			</p>
			{connection.default_for_roles.length > 0 && (
				<div className="tags">
					<span className="sr-only">Default for:</span>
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
					title={canWrite ? undefined : writeDisabledReason}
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
							title={canWrite ? undefined : writeDisabledReason}
							onClick={() => onEdit(connection)}
						>
							Edit
						</button>
						<ConfirmButton
							label="Delete"
							confirmLabel="Delete for good"
							confirmNote="Role defaults that use it are cleared."
							disabled={!canWrite}
							title={canWrite ? undefined : writeDisabledReason}
							onConfirm={remove}
						/>
					</>
				)}
			</div>
			{!connection.editable && (
				<p className="hint">
					{describeReadOnlySource(connection, providerType)}
				</p>
			)}
		</article>
	);
}
