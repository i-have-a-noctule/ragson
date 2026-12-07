import {
	Boxes,
	LayoutDashboard,
	Link,
	ShieldCheck,
	Trash2,
	Users,
} from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { Fragment, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime, formatMs } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { CheckError } from "@/shared/ui/CheckError";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	useDeleteProviderConnection,
	useTestProviderConnection,
} from "../api/provider-mutations";
import { describeReadOnlySource } from "../model/connection-form";
import {
	PROVIDER_VIEWS,
	type ProviderView,
	SOURCE_LABELS,
} from "../model/provider-inventory";
import { CAPABILITY_LABELS, ROLE_LABELS } from "../model/provider-roles";
import type {
	ProviderConnectionView,
	ProviderTypeView,
	RoleDefaultsView,
} from "../model/provider-types";
import { ModelCatalog } from "./ModelCatalog";
import { StatusBadge } from "./StatusBadge";

const VIEW_LABELS: Record<ProviderView, string> = {
	overview: "Overview",
	models: "Models",
};

const VIEW_ICONS = { overview: LayoutDashboard, models: Boxes } as const;

const isProviderView = (value: string): value is ProviderView =>
	PROVIDER_VIEWS.some((candidate) => candidate === value);

interface ConnectionInspectorProps {
	connection: ProviderConnectionView;
	providerType: ProviderTypeView | undefined;
	connections: ProviderConnectionView[];
	defaults: RoleDefaultsView;
	view: ProviderView;
	canWrite: boolean;
	writeDisabledReason: string;
	onViewChange: (view: ProviderView) => void;
	onEdit: (connection: ProviderConnectionView) => void;
	onDeleted: () => void;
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
		<ul className="inspector-checks">
			{connection.enabled_capabilities.map((capability) => {
				const check = checksByCapability.get(capability);
				return (
					<li key={capability}>
						<span>{CAPABILITY_LABELS[capability]}</span>
						<code className="check-model">{check?.model ?? "Not tested"}</code>
						{check?.succeeded && (
							<span className="count">
								{check.latency_ms != null
									? formatMs(check.latency_ms)
									: "reachable"}
							</span>
						)}
						{check && !check.succeeded && (
							<span className="status-pill" data-status="failed">
								Failed
							</span>
						)}
						{check && !check.succeeded && check.error && (
							<CheckError error={check.error} />
						)}
					</li>
				);
			})}
		</ul>
	);
}

function ConnectionFacts({
	connection,
	providerType,
}: {
	connection: ProviderConnectionView;
	providerType: ProviderTypeView | undefined;
}) {
	const labelsByField = new Map(
		providerType?.credential_fields.map((field) => [field.name, field.label]),
	);
	const fields = [
		...Object.entries(connection.settings),
		...Object.entries(connection.secret_hints),
	];
	return (
		<dl className="inspector-facts">
			<dt>Provider</dt>
			<dd>{connection.provider_display_name}</dd>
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

export function ConnectionInspector({
	connection,
	providerType,
	connections,
	defaults,
	view,
	canWrite,
	writeDisabledReason,
	onViewChange,
	onEdit,
	onDeleted,
}: ConnectionInspectorProps) {
	const testConnection = useTestProviderConnection();
	const deleteConnection = useDeleteProviderConnection();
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

	const remove = async () => {
		setError(null);
		try {
			await deleteConnection.mutateAsync(connection.connection_id);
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
						Model provider · {SOURCE_LABELS[connection.source]}
					</span>
					<h2 className="display" id="inspector-title">
						{connection.display_name}
					</h2>
					<div className="inspector-status">
						<StatusBadge state={connection.status.state} />
						{connection.status.checked_at && (
							<span className="hint">
								Checked {formatDateTime(connection.status.checked_at)}
							</span>
						)}
					</div>
				</div>
				<div className="inspector-actions">
					{connection.editable && (
						<>
							<ConfirmButton
								labelIcon={Trash2}
								label="Delete"
								confirmLabel="Delete for good"
								confirmNote="Role defaults that use it are cleared."
								variant="quiet"
								tone="danger"
								disabled={!canWrite}
								title={writeTitle}
								onConfirm={remove}
							/>
							<Button
								type="button"
								variant="quiet"
								disabled={!canWrite}
								title={writeTitle}
								onClick={() => onEdit(connection)}
							>
								Edit
							</Button>
						</>
					)}
					<Button
						type="button"
						variant="secondary"
						disabled={!canWrite || isTesting || isLocked}
						title={writeTitle}
						aria-busy={isTesting || undefined}
						onClick={() => void runTest()}
					>
						{isTesting ? "Testing" : "Test connection"}
					</Button>
				</div>
			</header>

			{isLocked && (
				<Alert announces={false}>
					Its secrets are encrypted with a key the backend no longer has. Set
					PROVIDER_SECRETS_MASTER_KEYS or edit it to enter them again.
				</Alert>
			)}
			{error && <Alert>{error}</Alert>}

			<TabsPrimitive.Root
				value={view}
				onValueChange={(value) => {
					if (isProviderView(value)) onViewChange(value);
				}}
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label="Connection views"
				>
					{PROVIDER_VIEWS.map((candidate) => {
						const Icon = VIEW_ICONS[candidate];
						return (
							<TabsPrimitive.Trigger
								key={candidate}
								value={candidate}
								className="view-tab"
							>
								<Icon size={14} aria-hidden="true" />
								{VIEW_LABELS[candidate]}
							</TabsPrimitive.Trigger>
						);
					})}
				</TabsPrimitive.List>
			</TabsPrimitive.Root>

			{view === "overview" ? (
				<div className="inspector-grid">
					<section className="inspector-card" aria-labelledby="checks-title">
						<h2 className="inspector-card-title" id="checks-title">
							<ShieldCheck className="title-icon" aria-hidden="true" />
							Capabilities
						</h2>
						<CapabilityChecks connection={connection} />
					</section>
					<section className="inspector-card" aria-labelledby="roles-title">
						<h2 className="inspector-card-title" id="roles-title">
							<Users className="title-icon" aria-hidden="true" />
							Default for
						</h2>
						{connection.default_for_roles.length > 0 ? (
							<div className="tags">
								{connection.default_for_roles.map((role) => (
									<span key={role} className="index-chip">
										{ROLE_LABELS[role]}
									</span>
								))}
							</div>
						) : (
							<p className="hint">No role uses it by default.</p>
						)}
						<p className="inspector-note">
							Pick which of its models serves each role in Models.
						</p>
					</section>
					<section
						className="inspector-card"
						aria-labelledby="connection-title"
					>
						<h2 className="inspector-card-title" id="connection-title">
							<Link className="title-icon" aria-hidden="true" />
							Connection
						</h2>
						<ConnectionFacts
							connection={connection}
							providerType={providerType}
						/>
						{!connection.editable && (
							<p className="inspector-note">
								{describeReadOnlySource(connection, providerType)}
							</p>
						)}
					</section>
				</div>
			) : (
				<ModelCatalog
					connections={connections}
					defaults={defaults}
					canWrite={canWrite}
					writeDisabledReason={writeDisabledReason}
					connectionId={connection.connection_id}
				/>
			)}
		</section>
	);
}
