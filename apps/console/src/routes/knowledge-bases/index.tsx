import { createFileRoute } from "@tanstack/react-router";

import {
	KnowledgeBasesPage,
	knowledgeBasesQueryOptions,
	knowledgeBasesSearchSchema,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/")({
	validateSearch: knowledgeBasesSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: KnowledgeBasesRoute,
});

function KnowledgeBasesRoute() {
	return <KnowledgeBasesPage search={Route.useSearch()} />;
}
