import { Tabs as TabsPrimitive } from "radix-ui";
import { Fragment, useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { formatDateTime } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	BoxesIcon,
	LayoutDashboardIcon,
	LinkIcon,
	LogInIcon,
	ShieldCheckIcon,
	TrashIcon,
	UsersIcon,
} from "@/shared/ui/icons";
import {
	useDeleteProviderConnection,
	useStartChatGPTSignIn,
	useTestProviderConnection,
} from "../api/provider-mutations";
import {
	isSignInExpired,
	SIGN_IN_FAILURE_TEXTS,
	type SignInFailure,
} from "../model/chatgpt-plan";
import { describeReadOnlySource } from "../model/connection-form";
import {
	PROVIDER_VIEWS,
	type ProviderView,
	SOURCE_LABELS,
} from "../model/provider-inventory";
import { ROLE_LABELS } from "../model/provider-roles";
import type {
	ProviderConnectionView,
	ProviderTypeView,
	RoleDefaultsView,
} from "../model/provider-types";
import { ConnectionCheckList } from "./ConnectionCheckList";
import { ModelCatalog } from "./ModelCatalog";
import { ManageUsageLink } from "./PlanUsageNotice";
import { StatusBadge } from "./StatusBadge";

const VIEW_LABELS: Record<ProviderView, string> = {
	overview: "Overview",
	models: "Models",
};

const VIEW_ICONS = {
	overview: LayoutDashboardIcon,
	models: BoxesIcon,
} as const;

const isProviderView = (value: string): value is ProviderView =>
	PROVIDER_VIEWS.some((candidate) => candidate === value);

interface ConnectionInspectorProps {
	connection: ProviderConnectionView;
	providerType: ProviderTypeView | undefined;
	connections: ProviderConnectionView[];
	defaults: RoleDefaultsView;
	view: ProviderView;
	signInFailure: SignInFailure | null;
	onViewChange: (view: ProviderView) => void;
	onEdit: (connection: ProviderConnectionView) => void;
	onDeleted: () => void;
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
	if (providerType?.signs_in_with_browser)
		labelsByField.set("account", "ChatGPT account");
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
	signInFailure,
	onViewChange,
	onEdit,
	onDeleted,
}: ConnectionInspectorProps) {
	const testConnection = useTestProviderConnection();
	const deleteConnection = useDeleteProviderConnection();
	const signIn = useStartChatGPTSignIn();
	const [error, setError] = useState<string | null>(null);
	const signsInWithBrowser = providerType?.signs_in_with_browser ?? false;
	const subscription = providerType?.subscription;
	const isTesting = testConnection.isPending;
	const isLocked = connection.status.state === "locked";
	const needsSignIn =
		signsInWithBrowser && (isLocked || isSignInExpired(connection));

	const runTest = async () => {
		setError(null);
		try {
			await testConnection.mutateAsync({
				connectionId: connection.connection_id,
			});
		} catch (testError) {
			setError(messageOf(testError, "The test could not run."));
		}
	};

	const signInAgain = async () => {
		setError(null);
		try {
			await signIn.mutateAsync(connection.connection_id);
		} catch (signInError) {
			setError(messageOf(signInError, "The sign-in could not start."));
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
								labelIcon={TrashIcon}
								label="Delete"
								confirmLabel="Delete for good"
								confirmNote="Role defaults that use it are cleared."
								variant="quiet"
								tone="danger"
								onConfirm={remove}
							/>
							<Button
								type="button"
								variant="quiet"
								onClick={() => onEdit(connection)}
							>
								Edit
							</Button>
						</>
					)}
					<Button
						type="button"
						variant={needsSignIn ? "quiet" : "secondary"}
						disabled={isTesting || isLocked}
						aria-busy={isTesting || undefined}
						onClick={() => void runTest()}
					>
						{isTesting ? "Testing" : "Test connection"}
					</Button>
					{signsInWithBrowser && (
						<Button
							type="button"
							variant={needsSignIn ? "secondary" : "quiet"}
							disabled={signIn.isPending}
							aria-busy={signIn.isPending || undefined}
							onClick={() => void signInAgain()}
						>
							<LogInIcon size={16} aria-hidden="true" />
							Sign in again
						</Button>
					)}
				</div>
			</header>

			{isLocked && (
				<Alert announces={false}>
					Its secrets are encrypted with a key the backend no longer has. Set
					PROVIDER_SECRETS_MASTER_KEYS or{" "}
					{signsInWithBrowser
						? "sign in again."
						: "edit it to enter them again."}
				</Alert>
			)}
			{signInFailure &&
				!error &&
				!signIn.isPending &&
				testConnection.isIdle && (
					<Alert>{SIGN_IN_FAILURE_TEXTS[signInFailure]}</Alert>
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
							<ShieldCheckIcon className="title-icon" aria-hidden="true" />
							Capabilities
						</h2>
						<ConnectionCheckList
							capabilities={connection.enabled_capabilities}
							checks={connection.status.checks}
						/>
					</section>
					<section className="inspector-card" aria-labelledby="roles-title">
						<h2 className="inspector-card-title" id="roles-title">
							<UsersIcon className="title-icon" aria-hidden="true" />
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
							<LinkIcon className="title-icon" aria-hidden="true" />
							Connection
						</h2>
						<ConnectionFacts
							connection={connection}
							providerType={providerType}
						/>
						{subscription && <ManageUsageLink subscription={subscription} />}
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
					connectionId={connection.connection_id}
				/>
			)}
		</section>
	);
}
