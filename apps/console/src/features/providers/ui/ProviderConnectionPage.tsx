import { Link, useNavigate } from "@tanstack/react-router";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PlugIcon } from "@/shared/ui/icons";
import { Loader } from "@/shared/ui/Loader";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useProviders } from "../api/provider-queries";
import {
	findConnection,
	type ProviderConnectionSearch,
} from "../model/provider-inventory";
import { ROLE_TITLES } from "../model/role-tabs";
import { ConnectionInspector } from "./ConnectionInspector";

interface ProviderConnectionPageProps {
	connectionId: string;
	search: ProviderConnectionSearch;
}

/** Level 2 of the Models section: one provider connection, its checks and its models. */
export function ProviderConnectionPage({
	connectionId,
	search,
}: ProviderConnectionPageProps) {
	const providers = useProviders();
	const navigate = useNavigate();
	const { role } = search;
	const sectionSearch = { section: search.section ?? "connections" };
	const goBack = () =>
		void (role
			? navigate({ to: "/providers/roles/$role", params: { role } })
			: navigate({ to: "/providers", search: sectionSearch }));
	const connection =
		providers.status === "ready"
			? findConnection(providers.connections, connectionId)
			: null;

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="provider-connection-title">
				{role ? (
					<BackLink
						to="/providers/roles/$role"
						params={{ role }}
						label={`${ROLE_TITLES[role]} default`}
					/>
				) : (
					<BackLink to="/providers" search={sectionSearch} label="Models" />
				)}
				<PageHeader
					icon={PlugIcon}
					title="Connection details"
					titleId="provider-connection-title"
					description="Its checks, the roles it serves and the models it offers."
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
			{providers.status === "ready" && !connection && (
				<EmptyState
					icon={PlugIcon}
					title="Connection not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/providers" search={sectionSearch}>
								Go to Models
							</Link>
						</Button>
					}
				>
					No connection has the id {connectionId}. It may have been deleted.
				</EmptyState>
			)}
			{providers.status === "ready" && connection && (
				<ConnectionInspector
					key={connection.connection_id}
					connection={connection}
					providerType={providers.catalog.types.find(
						(providerType) =>
							providerType.provider_type === connection.provider_type,
					)}
					connections={providers.connections}
					defaults={providers.defaults}
					view={search.view ?? "overview"}
					signInFailure={search.signInError ?? null}
					onViewChange={(view) =>
						void navigate({
							to: "/providers/connections/$connectionId",
							params: { connectionId },
							search: { ...search, view, signInError: undefined },
							resetScroll: false,
						})
					}
					onEdit={(edited) =>
						void navigate({
							to: "/providers/connections/$connectionId/edit",
							params: { connectionId: edited.connection_id },
							search: {
								section: search.section,
								role: search.role,
								from: "details",
							},
						})
					}
					onDeleted={goBack}
				/>
			)}
		</div>
	);
}
