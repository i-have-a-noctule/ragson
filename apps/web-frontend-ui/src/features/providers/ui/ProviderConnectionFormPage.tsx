import { Link, useNavigate } from "@tanstack/react-router";
import { Plug } from "lucide-react";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useProviders } from "../api/provider-queries";
import {
	type ConnectionFormReturn,
	type ConnectionFormSearch,
	connectionFormReturn,
} from "../model/connection-form-return";
import { findConnection, READ_ONLY_REASON } from "../model/provider-inventory";
import { ROLE_TITLES } from "../model/role-tabs";
import { ConnectionForm } from "./ConnectionForm";

function ReturnLink({ target }: { target: ConnectionFormReturn }) {
	switch (target.screen) {
		case "details":
			return (
				<BackLink
					to="/providers/connections/$connectionId"
					params={{ connectionId: target.connectionId }}
					search={target.search}
					label="Connection details"
				/>
			);
		case "role":
			return (
				<BackLink
					to="/providers/roles/$role"
					params={{ role: target.role }}
					label={`${ROLE_TITLES[target.role]} default`}
				/>
			);
		case "section":
			return <BackLink to="/providers" search={target.search} label="Models" />;
	}
}

interface ProviderConnectionFormPageProps {
	/** The connection to edit, or null to add one. */
	connectionId: string | null;
	search: ConnectionFormSearch;
}

/** Level 2 of the Models section: add a provider connection, or edit one. */
export function ProviderConnectionFormPage({
	connectionId,
	search,
}: ProviderConnectionFormPageProps) {
	const providers = useProviders();
	const navigate = useNavigate();
	const target = connectionFormReturn(search, connectionId);
	const goBack = () => {
		switch (target.screen) {
			case "details":
				return void navigate({
					to: "/providers/connections/$connectionId",
					params: { connectionId: target.connectionId },
					search: target.search,
				});
			case "role":
				return void navigate({
					to: "/providers/roles/$role",
					params: { role: target.role },
				});
			case "section":
				return void navigate({ to: "/providers", search: target.search });
		}
	};
	const connection =
		providers.status === "ready" && connectionId
			? findConnection(providers.connections, connectionId)
			: null;
	const isMissing =
		providers.status === "ready" && connectionId !== null && !connection;
	const canWrite =
		providers.status === "ready" && providers.catalog.admin_token_configured;

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="connection-form-page-title">
				<ReturnLink target={target} />
				<PageHeader
					icon={Plug}
					title={
						connectionId
							? `Edit ${connection?.display_name ?? "connection"}`
							: "Add a connection"
					}
					titleId="connection-form-page-title"
					description="A provider account that serves models to one or more roles."
				/>
			</section>
			{providers.status === "loading" && (
				<span className="skeleton skeleton-node" />
			)}
			{providers.status === "failed" && (
				<Alert>
					<span>{providers.message}</span>
					<Button type="button" variant="quiet" onClick={providers.retry}>
						Try again
					</Button>
				</Alert>
			)}
			{providers.status === "ready" && !canWrite && (
				<Alert announces={false}>Read-only. {READ_ONLY_REASON}</Alert>
			)}
			{isMissing && (
				<EmptyState
					icon={Plug}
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
			{providers.status === "ready" && canWrite && !isMissing && (
				<ConnectionForm
					providerTypes={providers.catalog.types}
					connection={connection}
					initialProviderType={
						providers.catalog.types.find(
							(providerType) =>
								providerType.provider_type === search.providerType,
						)?.provider_type ?? null
					}
					connectedProviderTypes={
						new Set(
							providers.connections.map((connected) => connected.provider_type),
						)
					}
					secretsStorageAvailable={providers.catalog.secrets_storage_available}
					onDone={goBack}
				/>
			)}
		</div>
	);
}
