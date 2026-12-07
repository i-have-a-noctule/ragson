import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import {
	chunkerCatalogQueryOptions,
	KnowledgeBaseCreatePage,
	knowledgeBasesQueryOptions,
	organisersQueryOptions,
} from "@/features/knowledge-bases";

const searchSchema = z.object({
	knowledgeBaseId: z.string().optional(),
	step: z.enum(["chunking"]).optional(),
});

export const Route = createFileRoute("/knowledge-bases/new")({
	validateSearch: searchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(chunkerCatalogQueryOptions());
		void queryClient.prefetchQuery(organisersQueryOptions());
	},
	component: NewKnowledgeBaseRoute,
});

function NewKnowledgeBaseRoute() {
	const { knowledgeBaseId, step } = Route.useSearch();
	return (
		<KnowledgeBaseCreatePage knowledgeBaseId={knowledgeBaseId} step={step} />
	);
}
