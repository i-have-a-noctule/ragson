import { Link, useNavigate } from "@tanstack/react-router";
import { Plug } from "lucide-react";
import { Alert } from "@/shared/ui/Alert";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useProviders } from "../api/provider-queries";
import { READ_ONLY_REASON } from "../model/provider-inventory";
import { isRoleTab, ROLE_TITLES } from "../model/role-tabs";
import { RoleDefaultsPanel } from "./RoleDefaultsPanel";

const SECTION_SEARCH = { section: "defaults" } as const;

/** Level 2 of the Models section: the default connection and model of one role. */
export function ProviderRolePage({ role }: { role: string }) {
	const providers = useProviders();
	const navigate = useNavigate();

	if (!isRoleTab(role))
		return (
			<div className="workspace-section">
				<BackLink to="/providers" search={SECTION_SEARCH} label="Models" />
				<EmptyState
					icon={Plug}
					title="Role not found"
					action={
						<Button asChild variant="secondary">
							<Link to="/providers" search={SECTION_SEARCH}>
								Go to Models
							</Link>
						</Button>
					}
				>
					No model role is called {role}.
				</EmptyState>
			</div>
		);

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="provider-role-title">
				<BackLink to="/providers" search={SECTION_SEARCH} label="Models" />
				<PageHeader
					icon={Plug}
					title={`${ROLE_TITLES[role]} default`}
					titleId="provider-role-title"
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
			{providers.status === "ready" && (
				<RoleDefaultsPanel
					role={role}
					state={providers}
					canWrite={providers.catalog.admin_token_configured}
					writeDisabledReason={READ_ONLY_REASON}
					onAddConnection={(providerType) =>
						void navigate({
							to: "/providers/connections/new",
							search: { role, providerType },
						})
					}
					onManageConnection={(connectionId) =>
						void navigate({
							to: "/providers/connections/$connectionId",
							params: { connectionId },
							search: { role },
						})
					}
				/>
			)}
		</div>
	);
}
