import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { StatusLight } from "@/features/providers";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	type InventoryGroup,
	ResourceInventory,
} from "@/shared/ui/ResourceInventory";
import {
	type InfrastructureState,
	useInfrastructure,
} from "../api/infrastructure-queries";
import {
	activeConnectionOf,
	connectionsForKind,
	INFRASTRUCTURE_KINDS,
	KIND_LABELS,
} from "../model/infrastructure-catalog";
import {
	type InfrastructureSearch,
	selectedConnectionOf,
} from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
} from "../model/infrastructure-types";
import { DatabaseSwitchDialog } from "./DatabaseSwitchDialog";
import { InfrastructureConnectionForm } from "./InfrastructureConnectionForm";
import { InfrastructureInspector } from "./InfrastructureInspector";
import { SupportedVersions } from "./SupportedVersions";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON =
	"Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in web-frontend-ui to make changes.";
const EMPTY_KIND_NOTES: Record<InfrastructureKind, string> = {
	vector_store: "No vector store yet.",
	database: "No app database yet.",
	graph_store:
		"Not configured. The knowledge graph strategy and agentic link following are disabled until a Neo4j connection is added.",
};

type ReadyInfrastructureState = Extract<
	InfrastructureState,
	{ status: "ready" }
>;
type FormTarget = {
	connection: InfrastructureConnectionView | null;
} | null;

function InfrastructureSkeleton() {
	return (
		<div className="resource-layout" aria-busy="true">
			<div className="resource-inventory skeleton-lines">
				<span className="skeleton skeleton-node" />
				<span className="skeleton skeleton-node" />
				<span className="skeleton skeleton-node" />
			</div>
			<div className="resource-inspector">
				<span className="skeleton skeleton-node" />
			</div>
		</div>
	);
}

function inventoryGroups(
	connections: InfrastructureConnectionView[],
): InventoryGroup[] {
	return INFRASTRUCTURE_KINDS.map((kind) => ({
		id: kind,
		label: KIND_LABELS[kind],
		emptyNote: EMPTY_KIND_NOTES[kind],
		items: connectionsForKind(connections, kind).map((connection) => ({
			id: connection.connection_id,
			label: connection.display_name,
			marker: <StatusLight state={connection.status.state} />,
			tag: connection.active ? "active" : undefined,
		})),
	}));
}

interface ReadyInfrastructureProps {
	state: ReadyInfrastructureState;
	search: InfrastructureSearch;
	onSearchChange: (search: InfrastructureSearch) => void;
	onAdd: () => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
}

function ReadyInfrastructure({
	state,
	search,
	onSearchChange,
	onAdd,
	onEdit,
	onDatabaseSwitch,
}: ReadyInfrastructureProps) {
	const { catalog, connections, defaults, databaseCopy } = state;
	const canWrite = catalog.admin_token_configured;
	const selected = selectedConnectionOf(connections, search.connection);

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

			<div className="resource-layout">
				<ResourceInventory
					label="Infrastructure"
					groups={inventoryGroups(connections)}
					selectedId={selected?.connection_id ?? null}
					onSelect={(connectionId) =>
						onSearchChange({ connection: connectionId })
					}
					footer={
						<div className="inventory-footer">
							<Button
								type="button"
								variant="primary"
								disabled={!canWrite}
								title={canWrite ? undefined : READ_ONLY_REASON}
								onClick={onAdd}
							>
								<Plus size={14} aria-hidden="true" />
								Add connection
							</Button>
							<SupportedVersions infrastructureTypes={catalog.types} />
						</div>
					}
				/>
				{selected ? (
					<InfrastructureInspector
						key={selected.connection_id}
						connection={selected}
						infrastructureType={catalog.types.find(
							(infrastructureType) =>
								infrastructureType.infrastructure_type ===
								selected.infrastructure_type,
						)}
						activeConnection={activeConnectionOf(connections, selected.kind)}
						defaults={defaults}
						databaseCopy={databaseCopy}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onEdit={onEdit}
						onDatabaseSwitch={onDatabaseSwitch}
						onDeleted={() => onSearchChange({})}
					/>
				) : (
					<section className="resource-inspector">
						<h1 className="display">Infrastructure</h1>
						<p className="subhead">
							No connections yet. Add a vector store and an app database to run
							experiments.
						</p>
					</section>
				)}
			</div>
		</>
	);
}

interface InfrastructurePageProps {
	search: InfrastructureSearch;
}

export function InfrastructurePage({ search }: InfrastructurePageProps) {
	const state = useInfrastructure();
	const navigate = useNavigate();
	const [formTarget, setFormTarget] = useState<FormTarget>(null);
	const [databaseSwitchTarget, setDatabaseSwitchTarget] =
		useState<InfrastructureConnectionView | null>(null);
	const currentDatabase =
		state.status === "ready"
			? activeConnectionOf(state.connections, "database")
			: null;
	const showSearch = (nextSearch: InfrastructureSearch) =>
		void navigate({ to: "/infrastructure", search: nextSearch });

	return (
		<div className="workspace-section">
			{state.status === "loading" && <InfrastructureSkeleton />}
			{state.status === "failed" && (
				<Alert>
					<span>{state.message}</span>
					<Button type="button" variant="text" onClick={state.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{state.status === "ready" && (
				<>
					<ReadyInfrastructure
						state={state}
						search={search}
						onSearchChange={showSearch}
						onAdd={() => setFormTarget({ connection: null })}
						onEdit={(connection) => setFormTarget({ connection })}
						onDatabaseSwitch={setDatabaseSwitchTarget}
					/>
					<InfrastructureConnectionForm
						isOpen={formTarget !== null}
						infrastructureTypes={state.catalog.types}
						connection={formTarget?.connection ?? null}
						initialKind={formTarget?.connection?.kind ?? null}
						secretsStorageAvailable={state.catalog.secrets_storage_available}
						onClose={() => setFormTarget(null)}
					/>
					<DatabaseSwitchDialog
						target={databaseSwitchTarget}
						currentName={
							currentDatabase?.display_name ?? "the current database"
						}
						onClose={() => setDatabaseSwitchTarget(null)}
						onSwitched={() => setDatabaseSwitchTarget(null)}
					/>
				</>
			)}
		</div>
	);
}
