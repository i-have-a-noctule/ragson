import { useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import {
	type InfrastructureState,
	useInfrastructure,
} from "../api/infrastructure-queries";
import { activeConnectionOf } from "../model/infrastructure-catalog";
import {
	type InfrastructureSearch,
	selectedConnectionOf,
	storageBays,
} from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureTypeView,
} from "../model/infrastructure-types";
import { DatabaseSwitchDialog } from "./DatabaseSwitchDialog";
import { InfrastructureConnectionForm } from "./InfrastructureConnectionForm";
import { InfrastructureInspector } from "./InfrastructureInspector";
import { StorageRack } from "./StorageRack";
import { SupportedVersions } from "./SupportedVersions";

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
	infrastructureType: InfrastructureTypeView | null;
} | null;

function InfrastructureSkeleton() {
	return (
		<div className="storage-rack" aria-busy="true">
			<span className="skeleton rack-bay-skeleton" />
			<span className="skeleton rack-bay-skeleton" />
			<span className="skeleton rack-bay-skeleton" />
		</div>
	);
}

interface ReadyInfrastructureProps {
	state: ReadyInfrastructureState;
	search: InfrastructureSearch;
	onSearchChange: (search: InfrastructureSearch) => void;
	onAdd: (infrastructureType: InfrastructureTypeView | null) => void;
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

			<header className="inspector-head">
				<div className="inspector-title">
					<span className="inspector-eyebrow">Configure</span>
					<h1 className="display">Storage</h1>
					<p className="subhead">
						Three bays, one active engine each. Pick an engine to see its
						details, or add one that fits a bay.
					</p>
				</div>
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
			</header>

			<StorageRack
				bays={storageBays(connections, catalog.types)}
				selectedConnectionId={selected?.connection_id ?? null}
				canWrite={canWrite}
				writeDisabledReason={READ_ONLY_REASON}
				onSelect={(connectionId) =>
					onSearchChange({ connection: connectionId })
				}
				onAdd={onAdd}
			/>
			<SupportedVersions infrastructureTypes={catalog.types} />

			<div className="resource-layout">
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
						onAdd={(infrastructureType) =>
							setFormTarget({ connection: null, infrastructureType })
						}
						onEdit={(connection) =>
							setFormTarget({ connection, infrastructureType: null })
						}
						onDatabaseSwitch={setDatabaseSwitchTarget}
					/>
					<InfrastructureConnectionForm
						isOpen={formTarget !== null}
						infrastructureTypes={state.catalog.types}
						connection={formTarget?.connection ?? null}
						initialKind={
							formTarget?.connection?.kind ??
							formTarget?.infrastructureType?.kind ??
							null
						}
						initialType={
							formTarget?.infrastructureType?.infrastructure_type ?? null
						}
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
