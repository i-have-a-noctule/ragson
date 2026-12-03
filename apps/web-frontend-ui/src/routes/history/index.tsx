import { createFileRoute } from "@tanstack/react-router";

import { experimentsQueryOptions } from "@/features/experiments";
import { executionsQueryOptions, HistoryPage } from "@/features/history";

export const Route = createFileRoute("/history/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(experimentsQueryOptions());
		void queryClient.prefetchQuery(executionsQueryOptions());
	},
	component: HistoryPage,
});
