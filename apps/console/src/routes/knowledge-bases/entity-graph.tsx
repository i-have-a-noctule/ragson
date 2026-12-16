import { createFileRoute } from "@tanstack/react-router";

import {
	EntityGraphPage,
	entityGraphQueryOptions,
	entityGraphSearchSchema,
	knowledgeBasesQueryOptions,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/entity-graph")({
	validateSearch: entityGraphSearchSchema,
	loaderDeps: ({ search }) => search,
	loader: ({ context: { queryClient }, deps }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(entityGraphQueryOptions(deps));
	},
	component: EntityGraphRoute,
});

function EntityGraphRoute() {
	return <EntityGraphPage index={Route.useSearch()} />;
}
