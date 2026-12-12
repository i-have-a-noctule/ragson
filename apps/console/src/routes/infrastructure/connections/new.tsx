import { createFileRoute } from "@tanstack/react-router";

import {
	InfrastructureConnectionFormPage,
	infrastructureDefaultsQueryOptions,
	storeConnectionFormSearchSchema,
} from "@/features/infrastructure";

export const Route = createFileRoute("/infrastructure/connections/new")({
	validateSearch: storeConnectionFormSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(infrastructureDefaultsQueryOptions());
	},
	component: NewStoreConnectionRoute,
});

function NewStoreConnectionRoute() {
	return (
		<InfrastructureConnectionFormPage
			connectionId={null}
			search={Route.useSearch()}
		/>
	);
}
