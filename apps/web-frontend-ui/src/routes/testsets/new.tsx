import { createFileRoute } from "@tanstack/react-router";

import { NewTestsetPage, newTestsetSearchSchema } from "@/features/testsets";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/testsets/new")({
	validateSearch: newTestsetSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: NewTestsetRoute,
});

function NewTestsetRoute() {
	return <NewTestsetPage search={Route.useSearch()} />;
}
