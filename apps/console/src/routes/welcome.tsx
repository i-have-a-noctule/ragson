import { createFileRoute } from "@tanstack/react-router";

import { AuthLayout } from "@/features/auth";
import {
	ConnectAgentPage,
	connectAgentSearchSchema,
	mcpStatusQueryOptions,
} from "@/features/mcp";

export const Route = createFileRoute("/welcome")({
	validateSearch: connectAgentSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(mcpStatusQueryOptions());
	},
	component: WelcomeRoute,
});

function WelcomeRoute() {
	return <ConnectAgentPage search={Route.useSearch()} layout={AuthLayout} />;
}
