import { createFileRoute } from "@tanstack/react-router";

import {
	connectionFormSearchSchema,
	ProviderConnectionFormPage,
	providerCatalogQueryOptions,
	providerConnectionsQueryOptions,
} from "@/features/providers";

export const Route = createFileRoute(
	"/providers/connections/$connectionId/edit",
)({
	validateSearch: connectionFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(providerCatalogQueryOptions());
		void queryClient.prefetchQuery(providerConnectionsQueryOptions());
	},
	component: EditConnectionRoute,
});

function EditConnectionRoute() {
	const { connectionId } = Route.useParams();
	return (
		<ProviderConnectionFormPage
			key={connectionId}
			connectionId={connectionId}
			search={Route.useSearch()}
		/>
	);
}
