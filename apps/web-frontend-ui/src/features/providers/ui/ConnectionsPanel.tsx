import { Activity, CircleAlert, Plug, Plus } from "lucide-react";

import { messageOf } from "@/shared/api/api-error";
import {
	CONNECTION_STATE_LABELS,
	problemOf,
} from "@/shared/lib/connection-status";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Section } from "@/shared/ui/Section";
import { useTestProviderConnection } from "../api/provider-mutations";
import {
	connectionHealth,
	connectionUsage,
	orderedConnections,
} from "../model/provider-board";
import { SOURCE_LABELS } from "../model/provider-inventory";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import type { ProviderConnectionView } from "../model/provider-types";
import { StatusBadge } from "./StatusBadge";

interface ConnectionRowProps {
	connection: ProviderConnectionView;
	canWrite: boolean;
	writeDisabledReason: string;
	onManage: (connectionId: string) => void;
	onFixConnection: (connection: ProviderConnectionView) => void;
}

function ConnectionRow({
	connection,
	canWrite,
	writeDisabledReason,
	onManage,
	onFixConnection,
}: ConnectionRowProps) {
	const testConnection = useTestProviderConnection();
	const problem = problemOf(connection.status);
	const isTesting = testConnection.isPending;
	return (
		<li className="connection-row">
			<span className="provider-mark">
				<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
			</span>
			<div className="connection-row-text">
				<span className="mc-name">{connection.display_name}</span>
				<span className="mc-sub">
					{connection.provider_display_name} ·{" "}
					{SOURCE_LABELS[connection.source]} · {connectionUsage(connection)}
				</span>
			</div>
			<StatusBadge state={connection.status.state} />
			<div className="connection-row-actions">
				<Button
					type="button"
					variant="text"
					onClick={() => onManage(connection.connection_id)}
				>
					Manage
				</Button>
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
			</div>
			{problem && (
				<div className="row-problem">
					<CircleAlert aria-hidden="true" />
					<p>
						<span className="row-problem-text" title={problem.summary}>
							{problem.summary}
						</span>{" "}
						<Button
							type="button"
							variant="text"
							onClick={() => onFixConnection(connection)}
						>
							{connection.editable ? "Edit connection" : "View details"}
						</Button>
					</p>
				</div>
			)}
			{testConnection.isError && (
				<div className="row-problem" role="alert">
					<CircleAlert aria-hidden="true" />
					<p>{messageOf(testConnection.error, "The test could not run.")}</p>
				</div>
			)}
		</li>
	);
}

interface ConnectionsPanelProps {
	connections: ProviderConnectionView[];
	canWrite: boolean;
	writeDisabledReason: string;
	onManage: (connectionId: string) => void;
	onFixConnection: (connection: ProviderConnectionView) => void;
	onAddConnection: () => void;
}

export function ConnectionsPanel({
	connections,
	onAddConnection,
	...rowProps
}: ConnectionsPanelProps) {
	const count = connections.length;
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
			{count === 0 ? (
				<EmptyState
					icon={Plug}
					title="No connection yet"
					action={
						<Button
							type="button"
							variant="secondary"
							disabled={!rowProps.canWrite}
							title={
								rowProps.canWrite ? undefined : rowProps.writeDisabledReason
							}
							onClick={onAddConnection}
						>
							<Plus size={14} aria-hidden="true" />
							Add connection
						</Button>
					}
				>
					A connection gives the app access to a model provider, such as OpenAI
					or a local model server.
				</EmptyState>
			) : (
				<ul className="connection-rows">
					{orderedConnections(connections).map((connection) => (
						<ConnectionRow
							key={connection.connection_id}
							connection={connection}
							{...rowProps}
						/>
					))}
				</ul>
			)}
		</Section>
	);
}
