import { createFileRoute } from "@tanstack/react-router";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import { NewTestsetPage, newTestsetSearchSchema } from "@/features/testsets";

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
