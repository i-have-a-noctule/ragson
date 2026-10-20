import { createFileRoute } from "@tanstack/react-router";

import {
	ExperimentsPage,
	experimentsQueryOptions,
} from "@/features/experiments";

export const Route = createFileRoute("/experiments/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(experimentsQueryOptions());
	},
	component: ExperimentsPage,
});
