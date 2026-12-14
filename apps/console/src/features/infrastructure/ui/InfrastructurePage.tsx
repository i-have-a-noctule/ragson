import { Link, useNavigate } from "@tanstack/react-router";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PlusIcon, ServerIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	type InfrastructureState,
	useInfrastructure,
} from "../api/infrastructure-queries";
import { storageBays } from "../model/infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
} from "../model/infrastructure-types";
import { StorageSlot } from "./StorageSlot";

const KEY_GENERATION_COMMAND =
	'uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"';

type ReadyInfrastructureState = Extract<
	InfrastructureState,
	{ status: "ready" }
>;

function InfrastructureSkeleton() {
	return <Loader size="page" label="Loading storage" />;
}

interface ReadyInfrastructureProps {
	state: ReadyInfrastructureState;
	onAdd: (kind: InfrastructureKind | null) => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
}

function ReadyInfrastructure({
	state,
	onAdd,
	onEdit,
}: ReadyInfrastructureProps) {
	const navigate = useNavigate();
	const { catalog, connections } = state;
	const bays = storageBays(connections);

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

			<div className="storage-slots section-stack">
				{bays.map((bay) => (
					<StorageSlot
						key={bay.kind}
						bay={bay}
						infrastructureTypes={catalog.types}
						onChoose={(kind) =>
							void navigate({
								to: "/infrastructure/stores/$kind",
								params: { kind },
							})
						}
						onAdd={onAdd}
						onDetails={(connectionId) =>
							void navigate({
								to: "/infrastructure/connections/$connectionId",
								params: { connectionId },
							})
						}
						onEdit={onEdit}
					/>
				))}
			</div>
		</>
	);
}

export function InfrastructurePage() {
	const state = useInfrastructure();
	const navigate = useNavigate();

	return (
		<div className="workspace-section">
			<PageHeader
				icon={ServerIcon}
				title="Storage"
				description="The app uses one active store of each kind: a vector store, an app database, a graph store and a lexical store. Change which one, or add a connection."
				actions={
					<Button asChild variant="primary">
						<Link to="/infrastructure/connections/new">
							<PlusIcon size={14} aria-hidden="true" />
							Add connection
						</Link>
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
				<ReadyInfrastructure
					state={state}
					onAdd={(kind) =>
						void navigate({
							to: "/infrastructure/connections/new",
							search: { kind: kind ?? undefined },
						})
					}
					onEdit={(connection) =>
						void navigate({
							to: "/infrastructure/connections/$connectionId/edit",
							params: { connectionId: connection.connection_id },
						})
					}
				/>
			)}
		</div>
	);
}
