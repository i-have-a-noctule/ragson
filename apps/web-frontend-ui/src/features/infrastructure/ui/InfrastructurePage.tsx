import { useNavigate } from "@tanstack/react-router";
import { Plus, Server } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import { SideDrawer } from "@/shared/ui/SideDrawer";
import {
	type InfrastructureState,
	useInfrastructure,
} from "../api/infrastructure-queries";
import {
	activeConnectionOf,
	INFRASTRUCTURE_KINDS,
	KIND_LABELS,
} from "../model/infrastructure-catalog";
import {
	type InfrastructureSearch,
	storageBays,
} from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
} from "../model/infrastructure-types";
import { DatabaseSwitchDialog } from "./DatabaseSwitchDialog";
import { InfrastructureConnectionForm } from "./InfrastructureConnectionForm";
import { InfrastructureInspector } from "./InfrastructureInspector";
import { StorageSlot } from "./StorageSlot";
import { StoreChooser } from "./StoreChooser";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';
const READ_ONLY_REASON =
	"Set ADMIN_API_TOKEN in rag-backend and RAG_ADMIN_API_TOKEN in web-frontend-ui to make changes.";

type ReadyInfrastructureState = Extract<
	InfrastructureState,
	{ status: "ready" }
>;
type FormTarget = {
	connection: InfrastructureConnectionView | null;
	kind: InfrastructureKind | null;
} | null;

function InfrastructureSkeleton() {
	return (
		<div className="storage-slots" aria-busy="true">
			{INFRASTRUCTURE_KINDS.map((kind) => (
				<span key={kind} className="skeleton storage-slot-skeleton" />
			))}
		</div>
	);
}

interface ReadyInfrastructureProps {
	state: ReadyInfrastructureState;
	search: InfrastructureSearch;
	onSearchChange: (search: InfrastructureSearch) => void;
	onAdd: (kind: InfrastructureKind | null) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
}

const chooserTitle = (kind: InfrastructureKind) =>
	`Choose the ${KIND_LABELS[kind].toLowerCase()}`;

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
	const bays = storageBays(connections);
	const chosenBay = bays.find((bay) => bay.kind === search.kind);
	const detailed = connections.find(
		(connection) => connection.connection_id === search.connection,
	);
	const showDetails = (connectionId: string) =>
		onSearchChange({ connection: connectionId });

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

			<div className="storage-slots section-stack">
				{bays.map((bay) => (
					<StorageSlot
						key={bay.kind}
						bay={bay}
						infrastructureTypes={catalog.types}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onChoose={(kind) => onSearchChange({ kind })}
						onAdd={onAdd}
						onDetails={showDetails}
						onEdit={onEdit}
					/>
				))}
			</div>

			<SideDrawer
				isOpen={chosenBay !== undefined}
				title={chosenBay ? chooserTitle(chosenBay.kind) : null}
				onClose={() => onSearchChange({})}
			>
				{chosenBay && (
					<StoreChooser
						bay={chosenBay}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onAdd={() => onAdd(chosenBay.kind)}
						onDetails={(connectionId) =>
							onSearchChange({ kind: chosenBay.kind, connection: connectionId })
						}
						onEdit={onEdit}
						onDatabaseSwitch={onDatabaseSwitch}
					/>
				)}
			</SideDrawer>

			<SideDrawer
				isOpen={detailed !== undefined}
				isWide
				title="Connection details"
				back={
					chosenBay
						? {
								label: chooserTitle(chosenBay.kind),
								onBack: () => onSearchChange({ kind: chosenBay.kind }),
							}
						: undefined
				}
				onClose={() => onSearchChange({})}
			>
				{detailed && (
					<InfrastructureInspector
						key={detailed.connection_id}
						connection={detailed}
						infrastructureType={catalog.types.find(
							(infrastructureType) =>
								infrastructureType.infrastructure_type ===
								detailed.infrastructure_type,
						)}
						activeConnection={activeConnectionOf(connections, detailed.kind)}
						defaults={defaults}
						databaseCopy={databaseCopy}
						canWrite={canWrite}
						writeDisabledReason={READ_ONLY_REASON}
						onEdit={onEdit}
						onDatabaseSwitch={onDatabaseSwitch}
						onDeleted={() => onSearchChange({})}
					/>
				)}
			</SideDrawer>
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
	const canWrite =
		state.status === "ready" && state.catalog.admin_token_configured;
	const showSearch = (nextSearch: InfrastructureSearch) =>
		void navigate({ to: "/infrastructure", search: nextSearch });

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Server}
				title="Storage"
				description="The app uses one active store of each kind: a vector store, an app database and a graph store. Change which one, or add a connection."
				actions={
					<Button
						type="button"
						variant="primary"
						disabled={!canWrite}
						title={canWrite ? undefined : READ_ONLY_REASON}
						onClick={() => setFormTarget({ connection: null, kind: null })}
					>
						<Plus size={14} aria-hidden="true" />
						Add connection
					</Button>
				}
			/>
			{state.status === "loading" && <InfrastructureSkeleton />}
			{state.status === "failed" && (
				<Alert>
					<span>{state.message}</span>
					<Button type="button" variant="quiet" onClick={state.retry}>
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
						onAdd={(kind) => setFormTarget({ connection: null, kind })}
						onEdit={(connection) =>
							setFormTarget({ connection, kind: connection.kind })
						}
						onDatabaseSwitch={setDatabaseSwitchTarget}
					/>
					<InfrastructureConnectionForm
						isOpen={formTarget !== null}
						back={
							search.connection
								? {
										label: "Connection details",
										onBack: () => setFormTarget(null),
									}
								: search.kind
									? {
											label: chooserTitle(search.kind),
											onBack: () => setFormTarget(null),
										}
									: undefined
						}
						infrastructureTypes={state.catalog.types}
						connection={formTarget?.connection ?? null}
						initialKind={formTarget?.kind ?? null}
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
