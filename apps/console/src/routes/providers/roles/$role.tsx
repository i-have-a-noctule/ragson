import { createFileRoute } from "@tanstack/react-router";

import {
	ProviderRolePage,
	providerCatalogQueryOptions,
	providerConnectionsQueryOptions,
	roleDefaultsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute("/providers/roles/$role")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
		void queryClient.prefetchQuery(roleDefaultsQueryOptions());
	},
	component: ProviderRoleRoute,
});

function ProviderRoleRoute() {
	const { role } = Route.useParams();
	return <ProviderRolePage key={role} role={role} />;
}
