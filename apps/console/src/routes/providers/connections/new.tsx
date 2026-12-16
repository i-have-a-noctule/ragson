import { createFileRoute } from "@tanstack/react-router";

import {
	ConnectionSetupPage,
	connectionFormSearchSchema,
	providerCatalogQueryOptions,
	providerConnectionsQueryOptions,
	roleDefaultsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute("/providers/connections/new")({
	validateSearch: connectionFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
		void queryClient.prefetchQuery(roleDefaultsQueryOptions());
	},
	component: NewConnectionRoute,
});

function NewConnectionRoute() {
	return <ConnectionSetupPage search={Route.useSearch()} />;
}
