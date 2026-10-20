import { createFileRoute } from "@tanstack/react-router";

import {
	parameterCatalogQueryOptions,
	StrategiesPage,
} from "@/features/strategies";

export const Route = createFileRoute("/strategies")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(parameterCatalogQueryOptions());
	},
	component: StrategiesPage,
});
