import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, Server } from "lucide-react";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { PageHeader } from "@/shared/ui/PageHeader";
import {
	type InfrastructureState,
	useInfrastructure,
} from "../api/infrastructure-queries";
import { INFRASTRUCTURE_KINDS } from "../model/infrastructure-catalog";
import {
	READ_ONLY_REASON,
	storageBays,
} from "../model/infrastructure-inventory";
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
	const canWrite = catalog.admin_token_configured;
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
	const canWrite =
		state.status === "ready" && state.catalog.admin_token_configured;

	return (
		<div className="workspace-section">
			<PageHeader
				icon={Server}
				title="Storage"
				description="The app uses one active store of each kind: a vector store, an app database and a graph store. Change which one, or add a connection."
				actions={
					canWrite ? (
						<Button asChild variant="primary">
							<Link to="/infrastructure/connections/new">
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
