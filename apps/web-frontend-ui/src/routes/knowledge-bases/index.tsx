import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeBaseDatasets } from "@/features/datasets";
import {
	KnowledgeBasesPage,
	knowledgeBasesQueryOptions,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: KnowledgeBasesRoute,
});

// Datasets depend on knowledge bases, so the route slots the datasets panel into the page.
function KnowledgeBasesRoute() {
	return <KnowledgeBasesPage datasets={<KnowledgeBaseDatasets />} />;
}
