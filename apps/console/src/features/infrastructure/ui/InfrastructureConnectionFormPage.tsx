import { Link, useNavigate } from "@tanstack/react-router";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ServerIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useInfrastructure } from "../api/infrastructure-queries";
import {
	type StoreConnectionFormReturn,
	type StoreConnectionFormSearch,
	storeConnectionFormReturn,
} from "../model/connection-form-return";
import { chooserTitleOf } from "../model/infrastructure-inventory";
import { InfrastructureConnectionForm } from "./InfrastructureConnectionForm";

function ReturnLink({ target }: { target: StoreConnectionFormReturn }) {
	switch (target.screen) {
		case "details":
			return (
				<BackLink
					to="/infrastructure/connections/$connectionId"
					params={{ connectionId: target.connectionId }}
					search={target.search}
					label="Connection details"
				/>
			);
		case "chooser":
			return (
				<BackLink
					to="/infrastructure/stores/$kind"
					params={{ kind: target.kind }}
					label={chooserTitleOf(target.kind)}
				/>
			);
		case "section":
			return <BackLink to="/infrastructure" label="Storage" />;
	}
}

interface InfrastructureConnectionFormPageProps {
	/** The connection to edit, or null to add one. */
	connectionId: string | null;
	search: StoreConnectionFormSearch;
}

/** Level 2 of the Storage section: add a store connection, or edit one. */
export function InfrastructureConnectionFormPage({
	connectionId,
	search,
}: InfrastructureConnectionFormPageProps) {
	const state = useInfrastructure();
	const navigate = useNavigate();
	const target = storeConnectionFormReturn(search, connectionId);
	const goBack = () => {
		switch (target.screen) {
			case "details":
				return void navigate({
					to: "/infrastructure/connections/$connectionId",
					params: { connectionId: target.connectionId },
					search: target.search,
				});
			case "chooser":
				return void navigate({
					to: "/infrastructure/stores/$kind",
					params: { kind: target.kind },
				});
			case "section":
				return void navigate({ to: "/infrastructure" });
		}
	};
	const connection =
		state.status === "ready" && connectionId
			? state.connections.find((each) => each.connection_id === connectionId)
			: undefined;
	const isMissing =
		state.status === "ready" && connectionId !== null && !connection;

	return (
		<div className="workspace-section">
			<section
				className="intro"
				aria-labelledby="store-connection-form-page-title"
			>
				<ReturnLink target={target} />
				<PageHeader
					icon={ServerIcon}
					title={
						connectionId
							? `Edit ${connection?.display_name ?? "connection"}`
							: "Add a connection"
					}
					titleId="store-connection-form-page-title"
					description="A vector store, an app database, a graph store or a lexical store."
				/>
			</section>
			{state.status === "loading" && (
				<Loader size="page" label="Loading the connection" />
			)}
			{state.status === "failed" && (
				<Alert>
					<span>{state.message}</span>
					<Button type="button" variant="quiet" onClick={state.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{isMissing && (
				<EmptyState
					icon={ServerIcon}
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
			{state.status === "ready" && !isMissing && (
				<InfrastructureConnectionForm
					infrastructureTypes={state.catalog.types}
					connection={connection ?? null}
					initialKind={connection ? connection.kind : (search.kind ?? null)}
					secretsStorageAvailable={state.catalog.secrets_storage_available}
					onDone={goBack}
				/>
			)}
		</div>
	);
}
