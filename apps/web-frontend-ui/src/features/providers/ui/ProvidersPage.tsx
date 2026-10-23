import { useNavigate } from "@tanstack/react-router";
import { Boxes, Plus } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	type InventoryGroup,
	ResourceInventory,
} from "@/shared/ui/ResourceInventory";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import {
	ALL_MODELS_ITEM_ID,
	activeProviderTab,
	availableItemId,
	availableProviderTypes,
	connectedInventoryOrder,
	describeRoleCount,
	findConnection,
	inventorySelectionOf,
	type ProvidersSearch,
	type ProviderView,
} from "../model/provider-inventory";
import type {
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "../model/provider-types";
import {
	CONNECTIONS_TAB,
	type ProviderTab,
	ROLE_TAB_ORDER,
	ROLE_TITLES,
} from "../model/role-tabs";
import { ConnectionForm } from "./ConnectionForm";
import { ConnectionInspector } from "./ConnectionInspector";
import { ModelCatalog } from "./ModelCatalog";
import { RoleDefaultsPanel } from "./RoleDefaultsPanel";
import { StatusLight } from "./StatusBadge";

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
		<div className="resource-layout" aria-busy="true">
			<div className="resource-inventory skeleton-lines">
				<span className="skeleton skeleton-node" />
				<span className="skeleton skeleton-node" />
			</div>
			<div className="resource-inspector">
				<span className="skeleton skeleton-node" />
			</div>
		</div>
	);
}

function inventoryGroups({
	connections,
	providerTypes,
	canWrite,
}: {
	connections: ProviderConnectionView[];
	providerTypes: ProviderTypeView[];
	canWrite: boolean;
}): InventoryGroup[] {
	return [
		{
			id: "catalog",
			label: "Catalog",
			items: [
				{
					id: ALL_MODELS_ITEM_ID,
					label: "All models",
					marker: <Boxes size={14} aria-hidden="true" />,
				},
			],
		},
		{
			id: "connected",
			label: "Connected",
			emptyNote: "No connections yet. Add one to use its models.",
			items: connectedInventoryOrder(connections).map((connection) => ({
				id: connection.connection_id,
				label: connection.display_name,
				marker: <StatusLight state={connection.status.state} />,
				tag: describeRoleCount(connection),
				tagTone: "active",
			})),
		},
		{
			id: "available",
			label: "Available to add",
			tone: "available",
			items: availableProviderTypes(providerTypes, connections).map(
				(providerType) => ({
					id: availableItemId(providerType.provider_type),
					label: providerType.display_name,
					marker: <Plus size={12} aria-hidden="true" />,
					disabled: !canWrite,
					title: canWrite ? undefined : READ_ONLY_REASON,
				}),
			),
		},
	];
}

interface ProviderTabsProps {
	activeTab: ProviderTab;
	state: ReadyProvidersState;
	onTabChange: (tab: ProviderTab) => void;
}

function ProviderTabs({ activeTab, state, onTabChange }: ProviderTabsProps) {
	return (
		<nav className="role-tabs" aria-label="Model roles">
			{ROLE_TAB_ORDER.map((role) => (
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
			<button
				type="button"
				className="role-tab"
				aria-current={activeTab === CONNECTIONS_TAB ? "page" : undefined}
				onClick={() => onTabChange(CONNECTIONS_TAB)}
			>
				Connections
				<span className="role-tab-count">{state.connections.length}</span>
			</button>
		</nav>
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
	const { catalog, connections, defaults } = state;
	const canWrite = catalog.admin_token_configured;
	const selected = findConnection(connections, search.connection);
	const activeTab = activeProviderTab(search);

	const chooseItem = (itemId: string) => {
		const selection = inventorySelectionOf(itemId);
		if (selection.kind === "catalog")
			return onSearchChange({ tab: CONNECTIONS_TAB });
		if (selection.kind === "connection")
			return onSearchChange({
				tab: CONNECTIONS_TAB,
				connection: selection.connectionId,
			});
		const providerType = catalog.types.find(
			(candidate) => candidate.provider_type === selection.providerType,
		);
		onAdd(providerType?.provider_type ?? null);
	};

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

			<ProviderTabs
				activeTab={activeTab}
				state={state}
				onTabChange={(tab) => onSearchChange({ tab })}
			/>

			{activeTab !== CONNECTIONS_TAB && (
				<RoleDefaultsPanel
					key={activeTab}
					role={activeTab}
					state={state}
					canWrite={canWrite}
					writeDisabledReason={READ_ONLY_REASON}
					onAddConnection={onAdd}
				/>
			)}

			{activeTab === CONNECTIONS_TAB && (
				<div className="resource-layout">
					<ResourceInventory
						label="Providers"
						groups={inventoryGroups({
							connections,
							providerTypes: catalog.types,
							canWrite,
						})}
						selectedId={selected?.connection_id ?? ALL_MODELS_ITEM_ID}
						onSelect={chooseItem}
						header={
							<Button
								type="button"
								variant="primary"
								disabled={!canWrite}
								title={canWrite ? undefined : READ_ONLY_REASON}
								onClick={() => onAdd(null)}
							>
								<Plus size={14} aria-hidden="true" />
								Add connection
							</Button>
						}
					/>
					{selected ? (
						<ConnectionInspector
							key={selected.connection_id}
							connection={selected}
							providerType={catalog.types.find(
								(providerType) =>
									providerType.provider_type === selected.provider_type,
							)}
							connections={connections}
							defaults={defaults}
							view={search.view ?? "overview"}
							canWrite={canWrite}
							writeDisabledReason={READ_ONLY_REASON}
							onViewChange={(view: ProviderView) =>
								onSearchChange({
									tab: CONNECTIONS_TAB,
									connection: selected.connection_id,
									view,
								})
							}
							onEdit={onEdit}
							onDeleted={() => onSearchChange({ tab: CONNECTIONS_TAB })}
						/>
					) : (
						<section
							className="resource-inspector"
							aria-labelledby="inspector-title"
						>
							<header className="inspector-title">
								<span className="inspector-eyebrow">Providers</span>
								<h1 className="display" id="inspector-title">
									All models
								</h1>
								<p className="subhead">
									Every model your connections offer and the role it serves by
									default. A run can pick its own model for any role; these
									defaults fill in the rest.
								</p>
							</header>
							<ModelCatalog
								connections={connections}
								defaults={defaults}
								canWrite={canWrite}
								writeDisabledReason={READ_ONLY_REASON}
							/>
						</section>
					)}
				</div>
			)}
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
