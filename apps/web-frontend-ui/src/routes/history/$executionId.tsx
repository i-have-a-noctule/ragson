import { createFileRoute } from "@tanstack/react-router";

import { ExecutionPage, executionQueryOptions } from "@/features/history";

export const Route = createFileRoute("/history/$executionId")({
	loader: ({ context: { queryClient }, params: { executionId } }) => {
		void queryClient.prefetchQuery(executionQueryOptions(executionId));
	},
	component: ExecutionRoute,
});

function ExecutionRoute() {
	const { executionId } = Route.useParams();
	return <ExecutionPage key={executionId} executionId={executionId} />;
}
