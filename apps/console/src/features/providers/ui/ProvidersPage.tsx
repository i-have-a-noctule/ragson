import { Link, useNavigate } from "@tanstack/react-router";
import { Tabs as TabsPrimitive } from "radix-ui";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	PlugIcon,
	PlusIcon,
	Settings2Icon,
	UsersIcon,
} from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { type ProvidersState, useProviders } from "../api/provider-queries";
import { problemConnectionCount } from "../model/provider-board";
import {
	isProviderSection,
	type ProvidersSearch,
} from "../model/provider-inventory";
import type {
	ProviderConnectionView,
	ProviderType,
} from "../model/provider-types";
import type { RoleTab } from "../model/role-tabs";
import { ConnectionsPanel } from "./ConnectionsPanel";
import { DefaultModelsPanel } from "./DefaultModelsPanel";
import { DefaultTemperaturesSection } from "./DefaultTemperaturesSection";
import { ModelCallsSection } from "./ModelCallsSection";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';

type ReadyProvidersState = Extract<ProvidersState, { status: "ready" }>;

function ProvidersSkeleton() {
	return <Loader size="page" label="Loading models" />;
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
						<UsersIcon size={14} aria-hidden="true" />
						Default models
					</TabsPrimitive.Trigger>
					<TabsPrimitive.Trigger value="connections" className="view-tab">
						<PlugIcon size={14} aria-hidden="true" />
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
					<TabsPrimitive.Trigger value="settings" className="view-tab">
						<Settings2Icon size={14} aria-hidden="true" />
						Model settings
					</TabsPrimitive.Trigger>
				</TabsPrimitive.List>
				<TabsPrimitive.Content value="defaults" className="models-tab">
					<DefaultModelsPanel
						state={state}
						onOpenRole={onOpenRole}
						onFixConnection={fixConnection}
						onAddConnection={() => onAdd(null)}
					/>
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="connections" className="models-tab">
					<ConnectionsPanel
						connections={connections}
						onFixConnection={fixConnection}
						onAddConnection={() => onAdd(null)}
					/>
				</TabsPrimitive.Content>
				<TabsPrimitive.Content value="settings" className="models-tab">
					<div className="section-stack">
						<ModelCallsSection />
						<DefaultTemperaturesSection />
					</div>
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
		void navigate({ to: "/providers", search: nextSearch, resetScroll: false });

	return (
		<div className="workspace-section">
			<PageHeader
				icon={PlugIcon}
				title="Models"
				description="Choose the default model for each role, manage the provider connections behind them, and set how models are called. An experiment can still choose its own."
				actions={
					<Button asChild variant="primary">
						<Link to="/providers/connections/new" search={{ section }}>
							<PlusIcon size={14} aria-hidden="true" />
							Add connection
						</Link>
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
