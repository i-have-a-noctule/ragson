import { createFileRoute } from "@tanstack/react-router";

import {
	connectionFormSearchSchema,
	ProviderConnectionFormPage,
	providerCatalogQueryOptions,
	providerConnectionsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute("/providers/connections/new")({
	validateSearch: connectionFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
	},
	component: NewConnectionRoute,
});

function NewConnectionRoute() {
	return (
		<ProviderConnectionFormPage
			connectionId={null}
			search={Route.useSearch()}
		/>
	);
}
