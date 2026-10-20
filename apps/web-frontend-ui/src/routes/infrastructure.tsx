import { createFileRoute } from "@tanstack/react-router";

import {
	InfrastructurePage,
	infrastructureDefaultsQueryOptions,
	infrastructureSearchSchema,
} from "@/features/infrastructure";

export const Route = createFileRoute("/infrastructure")({
	validateSearch: infrastructureSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(infrastructureDefaultsQueryOptions());
	},
	component: InfrastructureRoute,
});

function InfrastructureRoute() {
	return <InfrastructurePage search={Route.useSearch()} />;
}
