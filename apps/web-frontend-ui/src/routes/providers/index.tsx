import { createFileRoute } from "@tanstack/react-router";

import {
	ProvidersPage,
	providerCatalogQueryOptions,
	providerConnectionsQueryOptions,
	providersSearchSchema,
	roleDefaultsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute("/providers/")({
	validateSearch: providersSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
		void queryClient.prefetchQuery(roleDefaultsQueryOptions());
	},
	component: ProvidersRoute,
});

function ProvidersRoute() {
	return <ProvidersPage search={Route.useSearch()} />;
}
