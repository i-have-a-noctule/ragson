import { createFileRoute } from "@tanstack/react-router";

import {
	ProvidersPage,
	providerCatalogQueryOptions,
	providerConnectionsQueryOptions,
	roleDefaultsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute("/providers")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
		void queryClient.prefetchQuery(roleDefaultsQueryOptions());
	},
	component: ProvidersPage,
});
