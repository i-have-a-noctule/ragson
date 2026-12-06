import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import {
	IndexBuildPage,
	knowledgeBasesQueryOptions,
} from "@/features/knowledge-bases";

const searchSchema = z.object({
	knowledgeBaseId: z.string(),
});

export const Route = createFileRoute("/knowledge-bases/new-index")({
	validateSearch: searchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: NewIndexRoute,
});

function NewIndexRoute() {
	const { knowledgeBaseId } = Route.useSearch();
	return (
		<IndexBuildPage key={knowledgeBaseId} knowledgeBaseId={knowledgeBaseId} />
	);
}
