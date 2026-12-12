import { createFileRoute } from "@tanstack/react-router";

import {
	InfrastructureConnectionFormPage,
	infrastructureDefaultsQueryOptions,
	storeConnectionFormSearchSchema,
} from "@/features/infrastructure";

export const Route = createFileRoute(
	"/infrastructure/connections/$connectionId/edit",
)({
	validateSearch: storeConnectionFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(infrastructureDefaultsQueryOptions());
	},
	component: EditStoreConnectionRoute,
});

function EditStoreConnectionRoute() {
	const { connectionId } = Route.useParams();
	return (
		<InfrastructureConnectionFormPage
			key={connectionId}
			connectionId={connectionId}
			search={Route.useSearch()}
		/>
	);
}
