import { Link, useNavigate } from "@tanstack/react-router";
import { Server } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useInfrastructure } from "../api/infrastructure-queries";
import {
	chooserTitleOf,
	isInfrastructureKind,
	READ_ONLY_REASON,
	storageBays,
} from "../model/infrastructure-inventory";
import type { InfrastructureConnectionView } from "../model/infrastructure-types";
import { DatabaseSwitchDrawer } from "./DatabaseSwitchDrawer";
import { StoreChooser } from "./StoreChooser";

/** Level 2 of the Storage section: every connection of one kind, to choose the active one. */
export function StoreChooserPage({ kind }: { kind: string }) {
	const state = useInfrastructure();
	const navigate = useNavigate();
	const [databaseSwitchTarget, setDatabaseSwitchTarget] =
		useState<InfrastructureConnectionView | null>(null);

	if (!isInfrastructureKind(kind))
		return (
			<div className="workspace-section">
				<BackLink to="/infrastructure" label="Storage" />
				<EmptyState
					icon={Server}
					title="Store kind not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/infrastructure">Go to Storage</Link>
						</Button>
					}
				>
					No kind of store is called {kind}.
				</EmptyState>
			</div>
		);

	const bay =
		state.status === "ready"
			? storageBays(state.connections).find((each) => each.kind === kind)
			: undefined;

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="store-chooser-title">
				<BackLink to="/infrastructure" label="Storage" />
				<PageHeader
					icon={Server}
					title={chooserTitleOf(kind)}
					titleId="store-chooser-title"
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
			{state.status === "ready" && bay && (
				<>
					<StoreChooser
						bay={bay}
						canWrite={state.catalog.admin_token_configured}
						writeDisabledReason={READ_ONLY_REASON}
						onAdd={() =>
							void navigate({
								to: "/infrastructure/connections/new",
								search: { kind, from: "chooser" },
							})
						}
						onDetails={(connectionId) =>
							void navigate({
								to: "/infrastructure/connections/$connectionId",
								params: { connectionId },
								search: { kind },
							})
						}
						onEdit={(connection) =>
							void navigate({
								to: "/infrastructure/connections/$connectionId/edit",
								params: { connectionId: connection.connection_id },
								search: { kind, from: "chooser" },
							})
						}
						onDatabaseSwitch={setDatabaseSwitchTarget}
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
