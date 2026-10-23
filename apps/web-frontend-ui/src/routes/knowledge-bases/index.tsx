import { createFileRoute } from "@tanstack/react-router";

import {
	KnowledgeBasesPage,
	knowledgeBasesQueryOptions,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: KnowledgeBasesPage,
});
