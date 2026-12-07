import { Link, useNavigate } from "@tanstack/react-router";
import { Server } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useInfrastructure } from "../api/infrastructure-queries";
import { activeConnectionOf } from "../model/infrastructure-catalog";
import {
	chooserTitleOf,
	type InfrastructureConnectionSearch,
	READ_ONLY_REASON,
} from "../model/infrastructure-inventory";
import type { InfrastructureConnectionView } from "../model/infrastructure-types";
import { DatabaseSwitchDrawer } from "./DatabaseSwitchDrawer";
import { InfrastructureInspector } from "./InfrastructureInspector";

interface InfrastructureConnectionPageProps {
	connectionId: string;
	search: InfrastructureConnectionSearch;
}

/** Level 2 of the Storage section: one store connection, its checks and what it holds. */
export function InfrastructureConnectionPage({
	connectionId,
	search,
}: InfrastructureConnectionPageProps) {
	const state = useInfrastructure();
	const navigate = useNavigate();
	const [databaseSwitchTarget, setDatabaseSwitchTarget] =
		useState<InfrastructureConnectionView | null>(null);
	const { kind } = search;
	const goBack = () =>
		void (kind
			? navigate({ to: "/infrastructure/stores/$kind", params: { kind } })
			: navigate({ to: "/infrastructure" }));
	const connection =
		state.status === "ready"
			? state.connections.find((each) => each.connection_id === connectionId)
			: undefined;

	return (
		<div className="workspace-section">
			<section
				className="intro"
				aria-labelledby="infrastructure-connection-title"
			>
				{kind ? (
					<BackLink
						to="/infrastructure/stores/$kind"
						params={{ kind }}
						label={chooserTitleOf(kind)}
					/>
				) : (
					<BackLink to="/infrastructure" label="Storage" />
				)}
				<PageHeader
					icon={Server}
					title="Connection details"
					titleId="infrastructure-connection-title"
					description="Its checks, its version and what it holds."
				/>
			</section>
			{state.status === "loading" && (
				<span className="skeleton skeleton-node" />
			)}
			{state.status === "failed" && (
				<Alert>
					<span>{state.message}</span>
					<Button type="button" variant="quiet" onClick={state.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{state.status === "ready" && !connection && (
				<EmptyState
					icon={Server}
					title="Connection not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/infrastructure">Go to Storage</Link>
						</Button>
					}
				>
					No connection has the id {connectionId}. It may have been deleted.
				</EmptyState>
			)}
			{state.status === "ready" && connection && (
				<>
					<InfrastructureInspector
						key={connection.connection_id}
						connection={connection}
						infrastructureType={state.catalog.types.find(
							(infrastructureType) =>
								infrastructureType.infrastructure_type ===
								connection.infrastructure_type,
						)}
						activeConnection={activeConnectionOf(
							state.connections,
							connection.kind,
						)}
						defaults={state.defaults}
						databaseCopy={state.databaseCopy}
						canWrite={state.catalog.admin_token_configured}
						writeDisabledReason={READ_ONLY_REASON}
						onEdit={(edited) =>
							void navigate({
								to: "/infrastructure/connections/$connectionId/edit",
								params: { connectionId: edited.connection_id },
								search: { kind, from: "details" },
							})
						}
						onDatabaseSwitch={setDatabaseSwitchTarget}
						onDeleted={goBack}
					/>
					<DatabaseSwitchDrawer
						state={state}
						target={databaseSwitchTarget}
						onClose={() => setDatabaseSwitchTarget(null)}
					/>
				</>
			)}
		</div>
	);
}
