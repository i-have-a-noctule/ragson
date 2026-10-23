import { useNavigate } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import {
	activeProviderTab,
	findConnection,
	type ProvidersSearch,
	type ProviderView,
} from "../model/provider-inventory";
import type {
	ProviderConnectionView,
	ProviderType,
} from "../model/provider-types";
import { ROLE_TABS, ROLE_TITLES, type RoleTab } from "../model/role-tabs";
import { ConnectionForm } from "./ConnectionForm";
import { ConnectionInspector } from "./ConnectionInspector";
import { RoleDefaultsPanel } from "./RoleDefaultsPanel";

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
		<div className="role-layout" aria-busy="true">
			<div className="role-main">
				<span className="skeleton skeleton-node" />
				<span className="skeleton skeleton-node" />
			</div>
		</div>
	);
}

interface RoleTabsProps {
	activeTab: RoleTab;
	state: ReadyProvidersState;
	onTabChange: (tab: RoleTab) => void;
}

function RoleTabs({ activeTab, state, onTabChange }: RoleTabsProps) {
	return (
		<nav className="role-tabs" aria-label="Model roles">
			{ROLE_TABS.map((role) => (
				<button
					key={role}
					type="button"
					className="role-tab"
					aria-current={activeTab === role ? "page" : undefined}
					onClick={() => onTabChange(role)}
				>
					{ROLE_TITLES[role]}
					<span
						className="role-tab-mark"
						data-set={Boolean(state.defaults.defaults[role]) || undefined}
						aria-hidden="true"
					/>
				</button>
			))}
		</nav>
	);
}

interface ManageConnectionDrawerProps {
	state: ReadyProvidersState;
	connection: ProviderConnectionView | null;
	view: ProviderView;
	canWrite: boolean;
	onViewChange: (view: ProviderView) => void;
	onEdit: (connection: ProviderConnectionView) => void;
	onClose: () => void;
}

function ManageConnectionDrawer({
	state,
	connection,
	view,
	canWrite,
	onViewChange,
	onEdit,
	onClose,
}: ManageConnectionDrawerProps) {
	return (
		<DialogPrimitive.Root
			open={connection !== null}
			onOpenChange={(isOpen) => !isOpen && onClose()}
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
								Manage {connection?.display_name}
							</DialogPrimitive.Title>
							<DialogPrimitive.Close
								className="drawer-close"
								aria-label="Close"
							>
								<X aria-hidden="true" />
							</DialogPrimitive.Close>
						</header>
						{connection && (
							<div className="drawer-body scroll-visible">
								<ConnectionInspector
									key={connection.connection_id}
									connection={connection}
									providerType={state.catalog.types.find(
										(providerType) =>
											providerType.provider_type === connection.provider_type,
									)}
									connections={state.connections}
									defaults={state.defaults}
									view={view}
									canWrite={canWrite}
									writeDisabledReason={READ_ONLY_REASON}
									onViewChange={onViewChange}
									onEdit={onEdit}
									onDeleted={onClose}
								/>
							</div>
						)}
					</div>
				</DialogPrimitive.Content>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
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
	const activeTab = activeProviderTab(search);
	const managedConnection = findConnection(connections, search.connection);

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

			<div className="role-toolbar">
				<RoleTabs
					activeTab={activeTab}
					state={state}
					onTabChange={(tab) => onSearchChange({ tab })}
				/>
				<Button
					type="button"
					variant="quiet"
					disabled={!canWrite}
					title={canWrite ? undefined : READ_ONLY_REASON}
					onClick={() => onAdd(null)}
				>
					<Plus size={14} aria-hidden="true" />
					Add connection
				</Button>
			</div>

			<RoleDefaultsPanel
				key={activeTab}
				role={activeTab}
				state={state}
				canWrite={canWrite}
				writeDisabledReason={READ_ONLY_REASON}
				onAddConnection={onAdd}
				onManageConnection={(connectionId) =>
					onSearchChange({ tab: activeTab, connection: connectionId })
				}
			/>

			<ManageConnectionDrawer
				state={state}
				connection={managedConnection}
				view={search.view ?? "overview"}
				canWrite={canWrite}
				onViewChange={(view) =>
					onSearchChange({ ...search, tab: activeTab, view })
				}
				onEdit={onEdit}
				onClose={() => onSearchChange({ tab: activeTab })}
			/>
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

	return (
		<div className="workspace-section">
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
