import { createFileRoute } from "@tanstack/react-router";

import { StoreChangeCapability } from "@/features/infrastructure";
import {
	McpPage,
	mcpSearchSchema,
	mcpStatusQueryOptions,
} from "@/features/mcp";

export const Route = createFileRoute("/mcp")({
	validateSearch: mcpSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(mcpStatusQueryOptions());
	},
	component: McpRoute,
});

function McpRoute() {
	return (
		<McpPage
			search={Route.useSearch()}
			renderStoreCapability={(toolsByName) => (
				<StoreChangeCapability toolsByName={toolsByName} />
			)}
		/>
	);
}
