import { createFileRoute } from "@tanstack/react-router";

import {
	ProviderConnectionPage,
	providerCatalogQueryOptions,
	providerConnectionSearchSchema,
	providerConnectionsQueryOptions,
	roleDefaultsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute("/providers/connections/$connectionId/")({
	validateSearch: providerConnectionSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
		void queryClient.prefetchQuery(roleDefaultsQueryOptions());
	},
	component: ProviderConnectionRoute,
});

function ProviderConnectionRoute() {
	const { connectionId } = Route.useParams();
	return (
		<ProviderConnectionPage
			key={connectionId}
			connectionId={connectionId}
			search={Route.useSearch()}
		/>
	);
}
