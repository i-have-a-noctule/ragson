import { Link } from "@tanstack/react-router";
import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PlugIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useProviders } from "../api/provider-queries";
import {
	type ConnectionFormSearch,
	connectionFormReturn,
} from "../model/connection-form-return";
import { findConnection } from "../model/provider-inventory";
import { ConnectionForm } from "./ConnectionForm";
import { ReturnLink, useReturnTo } from "./ConnectionFormReturn";

interface ProviderConnectionFormPageProps {
	connectionId: string;
	search: ConnectionFormSearch;
}

/** Level 2 of the Models section: edit a provider connection. The guided setup adds one. */
export function ProviderConnectionFormPage({
	connectionId,
	search,
}: ProviderConnectionFormPageProps) {
	const providers = useProviders();
	const target = connectionFormReturn(search, connectionId);
	const goBack = useReturnTo(target);
	const connection =
		providers.status === "ready"
			? findConnection(providers.connections, connectionId)
			: null;
	const isMissing = providers.status === "ready" && !connection;

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="connection-form-page-title">
				<ReturnLink target={target} />
				<PageHeader
					icon={PlugIcon}
					title={`Edit ${connection?.display_name ?? "connection"}`}
					titleId="connection-form-page-title"
					description="A provider account that serves models to one or more roles."
				/>
			</section>
			{providers.status === "loading" && (
				<Loader size="page" label="Loading the connection" />
			)}
			{providers.status === "failed" && (
				<Alert>
					<span>{providers.message}</span>
					<Button type="button" variant="quiet" onClick={providers.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{isMissing && (
				<EmptyState
					icon={PlugIcon}
					title="Connection not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/providers" search={{ section: "connections" }}>
								Go to Models
							</Link>
						</Button>
					}
				>
					No connection has the id {connectionId}. It may have been deleted.
				</EmptyState>
			)}
			{providers.status === "ready" && !isMissing && (
				<ConnectionForm
					providerTypes={providers.catalog.types}
					connection={connection}
					initialProviderType={null}
					secretsStorageAvailable={providers.catalog.secrets_storage_available}
					onCancel={goBack}
					onSaved={goBack}
				/>
			)}
		</div>
	);
}
