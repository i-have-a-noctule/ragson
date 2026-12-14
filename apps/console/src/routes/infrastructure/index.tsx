import { createFileRoute } from "@tanstack/react-router";

import {
	InfrastructurePage,
	infrastructureDefaultsQueryOptions,
} from "@/features/infrastructure";

export const Route = createFileRoute("/infrastructure/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(infrastructureDefaultsQueryOptions());
	},
	component: InfrastructurePage,
});
