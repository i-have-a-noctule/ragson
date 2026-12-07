import { createFileRoute } from "@tanstack/react-router";

import {
	InfrastructureConnectionPage,
	infrastructureConnectionSearchSchema,
	infrastructureDefaultsQueryOptions,
} from "@/features/infrastructure";

export const Route = createFileRoute(
	"/infrastructure/connections/$connectionId/",
)({
	validateSearch: infrastructureConnectionSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(infrastructureDefaultsQueryOptions());
	},
	component: InfrastructureConnectionRoute,
});

function InfrastructureConnectionRoute() {
	const { connectionId } = Route.useParams();
	return (
		<InfrastructureConnectionPage
			key={connectionId}
			connectionId={connectionId}
			search={Route.useSearch()}
		/>
	);
}
