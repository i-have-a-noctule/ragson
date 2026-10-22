import { createFileRoute } from "@tanstack/react-router";

import { experimentsQueryOptions } from "@/features/experiments";
import { HistoryPage } from "@/features/history";

export const Route = createFileRoute("/history/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(experimentsQueryOptions());
	},
	component: HistoryPage,
});
