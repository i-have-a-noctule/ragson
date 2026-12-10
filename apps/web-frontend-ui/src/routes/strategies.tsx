import { createFileRoute } from "@tanstack/react-router";

import {
	parameterCatalogQueryOptions,
	StrategiesPage,
	strategiesSearchSchema,
} from "@/features/strategies";

export const Route = createFileRoute("/strategies")({
	validateSearch: strategiesSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(parameterCatalogQueryOptions());
	},
	component: StrategiesRoute,
});

function StrategiesRoute() {
	return <StrategiesPage search={Route.useSearch()} />;
}
