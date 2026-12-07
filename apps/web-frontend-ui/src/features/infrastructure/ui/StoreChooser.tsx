import { Activity, CircleAlert, Plus, Server, Trash2 } from "lucide-react";
import { useState } from "react";
import { StatusBadge } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import { CONNECTION_STATE_LABELS } from "@/shared/lib/connection-status";
import { formatInt } from "@/shared/lib/format";
import { Alert } from "@/shared/ui/Alert";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { ConfirmButton } from "@/shared/ui/ConfirmButton";
import {
	DataTable,
	type DataTableColumn,
	DataTableRowLink,
} from "@/shared/ui/DataTable";
import { EmptyState } from "@/shared/ui/EmptyState";
import { useDeleteInfrastructureConnections } from "../api/infrastructure-mutations";
import { KIND_LABELS } from "../model/infrastructure-catalog";
import {
	connectionAddress,
	KIND_CONTENTS,
	SOURCE_LABELS,
	type StorageBay,
} from "../model/infrastructure-inventory";
import type { InfrastructureConnectionView } from "../model/infrastructure-types";
import { STORAGE_LOGOS } from "../model/storage-logos";
import {
	MakeActiveButton,
	useActiveConnectionChange,
} from "./ConnectionControls";
import { kindWithArticle, StoreProblem } from "./StorageSlot";

interface StoreChooserProps {
	bay: StorageBay;
	canWrite: boolean;
	writeDisabledReason: string;
	onAdd: () => void;
	onEdit: (connection: InfrastructureConnectionView) => void;
	onDatabaseSwitch: (target: InfrastructureConnectionView) => void;
}

/** A connection added here that is not the active one can be deleted. */
const isDeletable = (connection: InfrastructureConnectionView) =>
	connection.editable && !connection.active;

// The active store first, then the standby ones; a vector store switch asks for a second click.
export function StoreChooser({
	bay,
	canWrite,
	writeDisabledReason,
	onAdd,
	onEdit,
	onDatabaseSwitch,
}: StoreChooserProps) {
	const activeChange = useActiveConnectionChange(bay.kind);
	const deleteConnections = useDeleteInfrastructureConnections();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const writeTitle = canWrite ? undefined : writeDisabledReason;
	const connections = [...(bay.active ? [bay.active] : []), ...bay.standby];
	const kindLabel = KIND_LABELS[bay.kind].toLowerCase();
	const remove = async (connectionIds: string[]) => {
		setFailureMessage(null);
		try {
			const outcome = await deleteConnections.mutateAsync(connectionIds);
			setFailureMessage(
				batchFailureMessage(
					outcome,
					(connectionId) =>
						connections.find(
							(connection) => connection.connection_id === connectionId,
						)?.display_name ?? connectionId,
				),
			);
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The connections could not be deleted."),
			);
		}
	};
	const columns: DataTableColumn<InfrastructureConnectionView>[] = [
		{
			id: "name",
			header: KIND_LABELS[bay.kind],
			icon: Server,
			sortValue: (connection) => connection.display_name,
			cell: (connection) => (
				<>
					<span className="data-table-name">
						<span className="store-mark">
							<BrandLogo logo={STORAGE_LOGOS[connection.infrastructure_type]} />
						</span>
						<DataTableRowLink
							to="/infrastructure/connections/$connectionId"
							params={{ connectionId: connection.connection_id }}
							search={{ kind: bay.kind }}
						>
							{connection.display_name}
						</DataTableRowLink>
						<span className="tag">{SOURCE_LABELS[connection.source]}</span>
						{connection.active && (
							<span className="tag tag-active">Active</span>
						)}
					</span>
					<StoreProblem connection={connection} onEdit={onEdit} />
				</>
			),
		},
		{
			id: "address",
			header: "Address",
			sortValue: (connection) =>
				connectionAddress(connection.settings) ?? connection.type_display_name,
			cell: (connection) => (
				<code className="store-row-address">
					{connectionAddress(connection.settings) ??
						connection.type_display_name}
				</code>
			),
		},
		{
			id: "status",
			header: "Status",
			icon: Activity,
			sortValue: (connection) =>
				CONNECTION_STATE_LABELS[connection.status.state],
			cell: (connection) => <StatusBadge state={connection.status.state} />,
		},
	];
	return (
		<div className="store-chooser">
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label={`${KIND_LABELS[bay.kind]} connections`}
				columns={columns}
				rows={connections}
				rowKey={(connection) => connection.connection_id}
				rowLabel={(connection) => connection.display_name}
				status="success"
				toolbar={
					<span>
						{KIND_CONTENTS[bay.kind]} The app uses one {kindLabel} at a time.
					</span>
				}
				summary={`${formatInt(connections.length)} ${connections.length === 1 ? "connection" : "connections"}`}
				empty={
					<EmptyState
						icon={Server}
						title={`No ${kindLabel} connection yet`}
						action={
							<Button
								type="button"
								variant="secondary"
								disabled={!canWrite}
								title={writeTitle}
								onClick={onAdd}
							>
								<Plus size={14} aria-hidden="true" />
								Add {kindWithArticle(bay.kind)} connection
							</Button>
						}
					>
						Add a connection to a {kindLabel} server, then make it the active
						one.
					</EmptyState>
				}
				rowActions={(connection) => (
					<span className="data-table-row-actions">
						{!connection.active && (
							<MakeActiveButton
								connection={connection}
								disabled={
									!canWrite ||
									activeChange.isSaving ||
									connection.status.state === "locked"
								}
								title={writeTitle}
								onApply={activeChange.apply}
								onDatabaseSwitch={onDatabaseSwitch}
								variant="text"
							/>
						)}
						{isDeletable(connection) && (
							<ConfirmButton
								icon={Trash2}
								variant="text"
								tone="danger"
								label={`Delete ${connection.display_name}`}
								confirmLabel="Delete for good"
								disabled={!canWrite}
								onConfirm={() => remove([connection.connection_id])}
							/>
						)}
					</span>
				)}
				selection={
					canWrite
						? {
								isSelectable: isDeletable,
								unselectableReason:
									"The active connection and connections from the environment or built in cannot be deleted.",
								actions: (selected, clear) => (
									<ConfirmButton
										variant="quiet"
										tone="danger"
										labelIcon={Trash2}
										label={`Delete ${formatInt(selected.length)}`}
										confirmLabel={`Delete ${formatInt(selected.length)} for good`}
										onConfirm={async () => {
											await remove(
												selected.map((connection) => connection.connection_id),
											);
											clear();
										}}
									/>
								),
							}
						: undefined
				}
			/>
			{activeChange.hint && (
				<p className="hint" role="status">
					{activeChange.hint}
				</p>
			)}
			{activeChange.error && (
				<div className="row-problem" role="alert">
					<CircleAlert aria-hidden="true" />
					<p>{activeChange.error}</p>
				</div>
			)}
			{connections.length > 0 && (
				<div className="run-actions">
					<Button
						type="button"
						variant="secondary"
						disabled={!canWrite}
						title={writeTitle}
						onClick={onAdd}
					>
						<Plus size={14} aria-hidden="true" />
						Add {kindWithArticle(bay.kind)} connection
					</Button>
				</div>
			)}
		</div>
	);
}
