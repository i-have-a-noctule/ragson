import { useNavigate } from "@tanstack/react-router";
import { Plug, Plus, Users } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useState } from "react";

import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import { problemConnectionCount } from "../model/provider-board";
import {
	findConnection,
	isProviderSection,
	type ProvidersSearch,
	type ProviderView,
} from "../model/provider-inventory";
import type {
	ProviderConnectionView,
	ProviderType,
} from "../model/provider-types";
import { ROLE_TITLES } from "../model/role-tabs";
import { ConnectionForm } from "./ConnectionForm";
import { ConnectionInspector } from "./ConnectionInspector";
import { ConnectionsPanel } from "./ConnectionsPanel";
import { DefaultModelsPanel } from "./DefaultModelsPanel";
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
		<div className="models-tabs" aria-busy="true">
			<span className="skeleton models-tabs-skeleton" />
			<span className="skeleton models-panel-skeleton" />
		</div>
	);
}

const needFixLabel = (count: number) =>
	count === 1 ? ", 1 needs a fix" : `, ${count} need a fix`;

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
	const section = search.section ?? "defaults";
	const openRole = search.tab;
	const managedConnection = findConnection(connections, search.connection);
	const problemCount = problemConnectionCount(connections);
	const showInSection = (next: ProvidersSearch) =>
		onSearchChange({ section: search.section, ...next });
	const manage = (connectionId: string) =>
		showInSection({ tab: openRole, connection: connectionId });
	const fixConnection = (connection: ProviderConnectionView) =>
		connection.editable ? onEdit(connection) : manage(connection.connection_id);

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

			<TabsPrimitive.Root
				value={section}
				onValueChange={(value) => {
					if (isProviderSection(value)) onSearchChange({ section: value });
				}}
				className="models-tabs"
			>
				<TabsPrimitive.List
					className="view-tabs view-tabs-line"
					aria-label="Models"
				>
					<TabsPrimitive.Trigger value="defaults" className="view-tab">
						<Users size={14} aria-hidden="true" />
						Default models
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="connections" className="view-tab">
						<Plug size={14} aria-hidden="true" />
						Connections
						<span className="view-tab-count">{connections.length}</span>
						{problemCount > 0 && (
							<>
								<span
									className="status-light"
									data-state="failing"
									aria-hidden="true"
								/>
								<span className="sr-only">{needFixLabel(problemCount)}</span>
							</>
						)}
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="defaults" className="models-tab">
					<DefaultModelsPanel
						state={state}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onOpenRole={(role) => showInSection({ tab: role })}
						onFixConnection={fixConnection}
						onAddConnection={() => onAdd(null)}
					/>
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="connections" className="models-tab">
					<ConnectionsPanel
						connections={connections}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onManage={manage}
						onFixConnection={fixConnection}
						onAddConnection={() => onAdd(null)}
					/>
				</TabsPrimitive.Content>
			</TabsPrimitive.Root>

			<SideDrawer
				isOpen={openRole !== undefined}
				isWide
				title={openRole ? `${ROLE_TITLES[openRole]} default` : null}
				onClose={() => showInSection({})}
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
				isWide
				title="Connection details"
				back={
					openRole
						? {
								label: `${ROLE_TITLES[openRole]} default`,
								onBack: () => showInSection({ tab: openRole }),
							}
						: undefined
				}
				onClose={() => showInSection({ tab: openRole })}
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
						onDeleted={() => showInSection({ tab: openRole })}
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
				description="Choose the default model for each role, and manage the provider connections behind them. An experiment can still choose its own."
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
					<Button type="button" variant="quiet" onClick={providers.retry}>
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
						back={
							search.connection
								? {
										label: "Connection details",
										onBack: () => setFormTarget(null),
									}
								: search.tab
									? {
											label: `${ROLE_TITLES[search.tab]} default`,
											onBack: () => setFormTarget(null),
										}
									: undefined
						}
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
