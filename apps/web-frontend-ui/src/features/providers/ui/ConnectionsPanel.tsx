import {
	Activity,
	ArrowRight,
	CircleAlert,
	Pencil,
	Plug,
	Plus,
	Trash2,
	Users,
} from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/shared/api/api-error";
import { batchFailureMessage } from "@/shared/lib/batch-delete";
import {
	CONNECTION_STATE_LABELS,
	problemOf,
} from "@/shared/lib/connection-status";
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
import { IconButton } from "@/shared/ui/IconButton";
import { Section } from "@/shared/ui/Section";
import {
	useDeleteProviderConnections,
	useTestProviderConnection,
	useTestProviderConnections,
} from "../api/provider-mutations";
import {
	connectionHealth,
	connectionUsage,
	orderedConnections,
} from "../model/provider-board";
import { SOURCE_LABELS } from "../model/provider-inventory";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import type { ProviderConnectionView } from "../model/provider-types";
import { StatusBadge } from "./StatusBadge";

function TestButton({
	connection,
	canWrite,
	writeDisabledReason,
}: {
	connection: ProviderConnectionView;
	canWrite: boolean;
	writeDisabledReason: string;
}) {
	const testConnection = useTestProviderConnection();
	const isTesting = testConnection.isPending;
	return (
		<IconButton
			icon={Activity}
			label={
				isTesting
					? `Testing ${connection.display_name}`
					: canWrite
						? `Test ${connection.display_name}`
						: writeDisabledReason
			}
			disabled={!canWrite || isTesting}
			aria-busy={isTesting || undefined}
			onClick={() => testConnection.mutate(connection.connection_id)}
		/>
	);
}

function StatusCell({
	connection,
	onFixConnection,
}: {
	connection: ProviderConnectionView;
	onFixConnection: (connection: ProviderConnectionView) => void;
}) {
	const problem = problemOf(connection.status);
	return (
		<span className="data-table-problems">
			<StatusBadge state={connection.status.state} />
			{problem && (
				<span className="row-problem">
					<CircleAlert aria-hidden="true" />
					<span>
						<span className="row-problem-text" title={problem.summary}>
							{problem.summary}
						</span>{" "}
						<Button
							type="button"
							variant="text"
							onClick={() => onFixConnection(connection)}
						>
							{connection.editable ? (
								<>
									<Pencil size={14} aria-hidden="true" />
									Edit connection
								</>
							) : (
								<>
									View details
									<ArrowRight size={14} aria-hidden="true" />
								</>
							)}
						</Button>
					</span>
				</span>
			)}
		</span>
	);
}

interface ConnectionsPanelProps {
	connections: ProviderConnectionView[];
	canWrite: boolean;
	writeDisabledReason: string;
	onFixConnection: (connection: ProviderConnectionView) => void;
	onAddConnection: () => void;
}

export function ConnectionsPanel({
	connections,
	canWrite,
	writeDisabledReason,
	onFixConnection,
	onAddConnection,
}: ConnectionsPanelProps) {
	const deleteConnections = useDeleteProviderConnections();
	const testConnections = useTestProviderConnections();
	const [failureMessage, setFailureMessage] = useState<string | null>(null);
	const count = connections.length;
	const nameOf = (connectionId: string) =>
		connections.find((connection) => connection.connection_id === connectionId)
			?.display_name ?? connectionId;
	const remove = async (connectionIds: string[]) => {
		setFailureMessage(null);
		try {
			const outcome = await deleteConnections.mutateAsync(connectionIds);
			setFailureMessage(batchFailureMessage(outcome, nameOf));
		} catch (error) {
			setFailureMessage(
				messageOf(error, "The connections could not be deleted."),
			);
		}
	};
	const test = async (connectionIds: string[]) => {
		setFailureMessage(null);
		try {
			await testConnections.mutateAsync(connectionIds);
		} catch (error) {
			setFailureMessage(messageOf(error, "The tests could not run."));
		}
	};
	const columns: DataTableColumn<ProviderConnectionView>[] = [
		{
			id: "name",
			header: "Connection",
			icon: Plug,
			sortValue: (connection) => connection.display_name,
			cell: (connection) => (
				<span className="data-table-name">
					<span className="provider-mark">
						<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
					</span>
					<span>
						<DataTableRowLink
							to="/providers/connections/$connectionId"
							params={{ connectionId: connection.connection_id }}
							search={{ section: "connections" }}
						>
							{connection.display_name}
						</DataTableRowLink>
						<p className="data-table-meta">
							{connection.provider_display_name} ·{" "}
							{SOURCE_LABELS[connection.source]}
						</p>
					</span>
				</span>
			),
		},
		{
			id: "usage",
			header: "Used by",
			icon: Users,
			sortValue: connectionUsage,
			cell: (connection) => (
				<span className="data-table-muted">{connectionUsage(connection)}</span>
			),
		},
		{
			id: "status",
			header: "Status",
			icon: Activity,
			sortValue: (connection) =>
				CONNECTION_STATE_LABELS[connection.status.state],
			cell: (connection) => (
				<StatusCell connection={connection} onFixConnection={onFixConnection} />
			),
		},
	];
	return (
		<Section
			icon={Plug}
			title={count === 1 ? "1 connection" : `${count} connections`}
			titleId="connections-title"
			aside={
				count > 0 && (
					<span className="connection-health">
						{connectionHealth(connections).map(({ state, count: total }) => (
							<span key={state} className="connection-health-item">
								<span
									className="status-light"
									data-state={state}
									aria-hidden="true"
								/>
								{total} {CONNECTION_STATE_LABELS[state].toLowerCase()}
							</span>
						))}
					</span>
				)
			}
		>
			{failureMessage && <Alert>{failureMessage}</Alert>}
			<DataTable
				label="Connections"
				columns={columns}
				rows={orderedConnections(connections)}
				rowKey={(connection) => connection.connection_id}
				rowLabel={(connection) => connection.display_name}
				status="success"
				toolbar={
					<span>
						Select connections added here to test or delete several at once.
					</span>
				}
				empty={
					<EmptyState
						icon={Plug}
						title="No connection yet"
						action={
							<Button
								type="button"
								variant="secondary"
								disabled={!canWrite}
								title={canWrite ? undefined : writeDisabledReason}
								onClick={onAddConnection}
							>
								<Plus size={14} aria-hidden="true" />
								Add connection
							</Button>
						}
					>
						A connection gives the app access to a model provider, such as
						OpenAI or a local model server.
					</EmptyState>
				}
				rowActions={(connection) => (
					<span className="data-table-row-actions">
						<TestButton
							connection={connection}
							canWrite={canWrite}
							writeDisabledReason={writeDisabledReason}
						/>
						{connection.editable && (
							<ConfirmButton
								icon={Trash2}
								variant="text"
								tone="danger"
								label={`Delete ${connection.display_name}`}
								confirmLabel="Delete for good"
								confirmNote="Role defaults that use it are cleared."
								disabled={!canWrite}
								onConfirm={() => remove([connection.connection_id])}
							/>
						)}
					</span>
				)}
				selection={
					canWrite
						? {
								isSelectable: (connection) => connection.editable,
								unselectableReason:
									"Connections from the environment or built in cannot be deleted here.",
								actions: (selected, clear) => {
									const connectionIds = selected.map(
										(connection) => connection.connection_id,
									);
									return (
										<>
											<ConfirmButton
												variant="quiet"
												tone="danger"
												labelIcon={Trash2}
												label={`Delete ${formatInt(selected.length)}`}
												confirmLabel={`Delete ${formatInt(selected.length)} for good`}
												confirmNote="Role defaults that use them are cleared."
												onConfirm={async () => {
													await remove(connectionIds);
													clear();
												}}
											/>
											<Button
												type="button"
												variant="secondary"
												disabled={testConnections.isPending}
												aria-busy={testConnections.isPending || undefined}
												onClick={() => void test(connectionIds)}
											>
												<Activity size={14} aria-hidden="true" />
												{testConnections.isPending
													? "Testing"
													: `Test ${formatInt(selected.length)}`}
											</Button>
										</>
									);
								},
							}
						: undefined
				}
			/>
		</Section>
	);
}
