import { Link, useNavigate } from "@tanstack/react-router";
import { Plug, Plus, Users } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";

import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import { problemConnectionCount } from "../model/provider-board";
import {
	isProviderSection,
	type ProvidersSearch,
	READ_ONLY_REASON,
} from "../model/provider-inventory";
import type {
	ProviderConnectionView,
	ProviderType,
} from "../model/provider-types";
import type { RoleTab } from "../model/role-tabs";
import { ConnectionsPanel } from "./ConnectionsPanel";
import { DefaultModelsPanel } from "./DefaultModelsPanel";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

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
	onOpenRole: (role: RoleTab) => void;
	onManage: (connectionId: string) => void;
	onEdit: (connection: ProviderConnectionView) => void;
	onAdd: (providerType: ProviderType | null) => void;
}

function ReadyProviders({
	state,
	search,
	onSearchChange,
	onOpenRole,
	onManage: manage,
	onEdit,
	onAdd,
}: ReadyProvidersProps) {
	const { catalog, connections } = state;
	const canWrite = catalog.admin_token_configured;
	const section = search.section ?? "defaults";
	const problemCount = problemConnectionCount(connections);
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
						onOpenRole={onOpenRole}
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
		</>
	);
}

interface ProvidersPageProps {
	search: ProvidersSearch;
}

export function ProvidersPage({ search }: ProvidersPageProps) {
	const providers = useProviders();
	const navigate = useNavigate();
	const section = search.section ?? "defaults";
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
					canWrite ? (
						<Button asChild variant="primary">
							<Link to="/providers/connections/new" search={{ section }}>
								<Plus size={14} aria-hidden="true" />
								Add connection
							</Link>
						</Button>
					) : (
						<Button
							type="button"
							variant="primary"
							disabled
							title={READ_ONLY_REASON}
						>
							<Plus size={14} aria-hidden="true" />
							Add connection
						</Button>
					)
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
				<ReadyProviders
					state={providers}
					search={search}
					onSearchChange={showSearch}
					onOpenRole={(role) =>
						void navigate({
							to: "/providers/roles/$role",
							params: { role },
						})
					}
					onManage={(connectionId) =>
						void navigate({
							to: "/providers/connections/$connectionId",
							params: { connectionId },
							search: { section },
						})
					}
					onEdit={(connection) =>
						void navigate({
							to: "/providers/connections/$connectionId/edit",
							params: { connectionId: connection.connection_id },
							search: { section },
						})
					}
					onAdd={(providerType) =>
						void navigate({
							to: "/providers/connections/new",
							search: { section, providerType: providerType ?? undefined },
						})
					}
				/>
			)}
		</div>
	);
}
