import { useNavigate } from "@tanstack/react-router";
import {
	Activity,
	ChevronRight,
	Plug,
	PlugZap,
	Plus,
	Users,
	X,
} from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { Meter, Panel, PanelGrid } from "@/shared/ui/Panel";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import { describeCurrentDefault } from "../model/model-catalog";
import {
	connectionHealth,
	connectionNote,
	unconnectedProviderTypes,
	verificationTag,
} from "../model/provider-board";
import {
	findConnection,
	type ProvidersSearch,
	type ProviderView,
} from "../model/provider-inventory";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import type {
	ProviderConnectionView,
	ProviderType,
} from "../model/provider-types";
import { ROLE_TABS, ROLE_TITLES, type RoleTab } from "../model/role-tabs";
import { ConnectionForm } from "./ConnectionForm";
import { ConnectionInspector } from "./ConnectionInspector";
import { RoleDefaultsPanel } from "./RoleDefaultsPanel";
import { StatusBadge, StatusLight } from "./StatusBadge";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON =
	"Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in web-frontend-ui to make changes.";

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;
type FormTarget = {
	connection: ProviderConnectionView | null;
	providerType: ProviderType | null;
} | null;

function ProvidersSkeleton() {
	return (
		<div className="mc-grid" aria-busy="true">
			<span className="skeleton mc-panel-skeleton" style={{ "--span": 7 }} />
			<span className="skeleton mc-panel-skeleton" style={{ "--span": 5 }} />
			<span className="skeleton mc-panel-skeleton" style={{ "--span": 12 }} />
		</div>
	);
}

interface SideDrawerProps {
	isOpen: boolean;
	title: ReactNode;
	onClose: () => void;
	children: ReactNode;
}

function SideDrawer({ isOpen, title, onClose, children }: SideDrawerProps) {
	return (
		<DialogPrimitive.Root
			open={isOpen}
			onOpenChange={(open) => !open && onClose()}
		>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Overlay className="drawer-backdrop" />
				<DialogPrimitive.Content
					className="drawer drawer-wide"
					aria-describedby={undefined}
				>
					<div className="drawer-panel">
						<header className="drawer-head">
							<DialogPrimitive.Title className="drawer-title">
								{title}
							</DialogPrimitive.Title>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{isOpen && (
							<div className="drawer-body scroll-visible">{children}</div>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}

function RoleAssignments({
	state,
	onOpenRole,
}: {
	state: ReadyProvidersState;
	onOpenRole: (role: RoleTab) => void;
}) {
	const { connections, defaults } = state;
	return (
		<Panel
			icon={Users}
			title="Role assignments"
			titleId="role-assignments-title"
			span={7}
		>
			<ul className="role-assignments">
				{ROLE_TABS.map((role) => {
					const selection = defaults.defaults[role];
					const connection = selection
						? findConnection(connections, selection.connection_id)
						: null;
					const tag = verificationTag(defaults.verifications?.[role]);
					return (
						<li key={role}>
							<button
								type="button"
								className="role-assignment"
								onClick={() => onOpenRole(role)}
							>
								<span className="role-assignment-name">
									<span className="mc-name">{ROLE_TITLES[role]}</span>
									<span className="mc-sub mc-mono">{role}</span>
								</span>
								{selection ? (
									<span className="role-assignment-model">
										{connection && (
											<BrandLogo
												logo={PROVIDER_LOGOS[connection.provider_type]}
											/>
										)}
										<span className="mc-mono">{selection.model}</span>
										{tag && (
											<span
												className="role-verification"
												data-tone={tag.tone}
												title={tag.reason}
											>
												{tag.label}
											</span>
										)}
									</span>
								) : (
									<span className="role-assignment-model" data-empty="true">
										{describeCurrentDefault(role, defaults, connections)}
									</span>
								)}
								<ChevronRight aria-hidden="true" />
							</button>
						</li>
					);
				})}
			</ul>
		</Panel>
	);
}

function ConnectionHealth({
	connections,
}: {
	connections: ProviderConnectionView[];
}) {
	const health = connectionHealth(connections);
	return (
		<Panel
			icon={Activity}
			title="Connection health"
			titleId="connection-health-title"
			span={5}
		>
			<div>
				<div className="mc-kpi">{connections.length}</div>
				<div className="mc-sub">
					{connections.length === 1 ? "connection" : "connections"}
				</div>
			</div>
			<div className="mc-stack">
				{health.map(({ state, count }) => (
					<div className="mc-bar-row" key={state}>
						<StatusBadge state={state} />
						<Meter
							fraction={count / connections.length}
							label={`${count} of ${connections.length}`}
							isBest={state === "ok"}
						/>
						<span>{count}</span>
					</div>
				))}
			</div>
		</Panel>
	);
}

interface ConnectionsBoardProps {
	state: ReadyProvidersState;
	canWrite: boolean;
	onManage: (connectionId: string) => void;
	onAdd: (providerType: ProviderType) => void;
}

function ConnectionsBoard({
	state,
	canWrite,
	onManage,
	onAdd,
}: ConnectionsBoardProps) {
	const available = unconnectedProviderTypes(
		state.catalog.types,
		state.connections,
	);
	return (
		<>
			<Panel icon={Plug} title="Connections" titleId="connections-title">
				<ul className="provider-tiles">
					{state.connections.map((connection) => (
						<li key={connection.connection_id}>
							<button
								type="button"
								className="provider-tile"
								data-state={connection.status.state}
								onClick={() => onManage(connection.connection_id)}
							>
								<span className="provider-mark">
									<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
								</span>
								<span className="provider-tile-text">
									<span className="mc-name">{connection.display_name}</span>
									<span className="mc-sub">{connectionNote(connection)}</span>
								</span>
								<StatusLight state={connection.status.state} />
							</button>
						</li>
					))}
				</ul>
			</Panel>
			{available.length > 0 && (
				<Panel
					icon={PlugZap}
					title="Available to add"
					titleId="available-providers-title"
				>
					<ul className="provider-tiles">
						{available.map((providerType) => (
							<li
								key={providerType.provider_type}
								className="provider-tile"
								data-state="off"
							>
								<span className="provider-mark">
									<BrandLogo
										logo={PROVIDER_LOGOS[providerType.provider_type]}
									/>
								</span>
								<span className="provider-tile-text">
									<span className="mc-name">{providerType.display_name}</span>
									<span className="mc-sub">Not connected</span>
								</span>
								<Button
									type="button"
									variant="quiet"
									disabled={!canWrite}
									title={canWrite ? undefined : READ_ONLY_REASON}
									onClick={() => onAdd(providerType.provider_type)}
								>
									<Plus size={14} aria-hidden="true" />
									Connect
								</Button>
							</li>
						))}
					</ul>
				</Panel>
			)}
		</>
	);
}

interface ReadyProvidersProps {
	state: ReadyProvidersState;
	search: ProvidersSearch;
	onSearchChange: (search: ProvidersSearch) => void;
	onEdit: (connection: ProviderConnectionView) => void;
	onAdd: (providerType: ProviderType | null) => void;
}

function ReadyProviders({
	state,
	search,
	onSearchChange,
	onEdit,
	onAdd,
}: ReadyProvidersProps) {
	const { catalog, connections } = state;
	const canWrite = catalog.admin_token_configured;
	const openRole = search.tab;
	const managedConnection = findConnection(connections, search.connection);
	const manage = (connectionId: string) =>
		onSearchChange({ tab: openRole, connection: connectionId });

	return (
		<>
			{!catalog.secrets_storage_available && (
				<Alert announces={false}>
					<span>
						Secrets entered here are disabled. Set PROVIDER_SECRETS_MASTER_KEYS
						in rag-backend to store them encrypted. Generate a key with:
					</span>
					<code>{KEY_GENERATION_COMMAND}</code>
				</Alert>
			)}
			{!canWrite && (
				<Alert announces={false}>Read-only. {READ_ONLY_REASON}</Alert>
			)}

			<PanelGrid>
				<RoleAssignments
					state={state}
					onOpenRole={(role) => onSearchChange({ tab: role })}
				/>
				<ConnectionHealth connections={connections} />
				<ConnectionsBoard
					state={state}
					canWrite={canWrite}
					onManage={manage}
					onAdd={onAdd}
				/>
			</PanelGrid>

			<SideDrawer
				isOpen={openRole !== undefined}
				title={openRole ? `${ROLE_TITLES[openRole]} default` : null}
				onClose={() => onSearchChange({})}
			>
				{openRole && (
					<RoleDefaultsPanel
						key={openRole}
						role={openRole}
						state={state}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onAddConnection={onAdd}
						onManageConnection={manage}
					/>
				)}
			</SideDrawer>

			<SideDrawer
				isOpen={managedConnection !== null}
				title={`Manage ${managedConnection?.display_name ?? ""}`}
				onClose={() => onSearchChange({ tab: openRole })}
			>
				{managedConnection && (
					<ConnectionInspector
						key={managedConnection.connection_id}
						connection={managedConnection}
						providerType={catalog.types.find(
							(providerType) =>
								providerType.provider_type === managedConnection.provider_type,
						)}
						connections={connections}
						defaults={state.defaults}
						view={search.view ?? "overview"}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onViewChange={(view: ProviderView) =>
							onSearchChange({ ...search, view })
						}
						onEdit={onEdit}
						onDeleted={() => onSearchChange({ tab: openRole })}
					/>
				)}
			</SideDrawer>
		</>
	);
}

interface ProvidersPageProps {
	search: ProvidersSearch;
}

export function ProvidersPage({ search }: ProvidersPageProps) {
	const providers = useProviders();
	const navigate = useNavigate();
	const [formTarget, setFormTarget] = useState<FormTarget>(null);
	const showSearch = (nextSearch: ProvidersSearch) =>
		void navigate({ to: "/providers", search: nextSearch });
	const canWrite =
		providers.status === "ready" && providers.catalog.admin_token_configured;

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Plug}
				title="Models"
				description="Connect model providers and pick the default model for each role. A run can still choose its own."
				actions={
					<Button
						type="button"
						variant="primary"
						disabled={!canWrite}
						title={canWrite ? undefined : READ_ONLY_REASON}
						onClick={() =>
							setFormTarget({ connection: null, providerType: null })
						}
					>
						<Plus size={14} aria-hidden="true" />
						Add connection
					</Button>
				}
			/>
			{providers.status === "loading" && <ProvidersSkeleton />}
			{providers.status === "failed" && (
				<Alert>
					<span>{providers.message}</span>
					<Button type="button" variant="text" onClick={providers.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{providers.status === "ready" && (
				<>
					<ReadyProviders
						state={providers}
						search={search}
						onSearchChange={showSearch}
						onEdit={(connection) =>
							setFormTarget({ connection, providerType: null })
						}
						onAdd={(providerType) =>
							setFormTarget({ connection: null, providerType })
						}
					/>
					<ConnectionForm
						isOpen={formTarget !== null}
						providerTypes={providers.catalog.types}
						connection={formTarget?.connection ?? null}
						initialProviderType={formTarget?.providerType ?? null}
						connectedProviderTypes={
							new Set(
								providers.connections.map(
									(connection) => connection.provider_type,
								),
							)
						}
						secretsStorageAvailable={
							providers.catalog.secrets_storage_available
						}
						onClose={() => setFormTarget(null)}
					/>
				</>
			)}
		</div>
	);
}
