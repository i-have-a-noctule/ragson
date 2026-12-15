import { createFileRoute } from "@tanstack/react-router";
import {
	BenchmarkCatalog,
	benchmarksQueryOptions,
} from "@/features/benchmarks";

import {
	KnowledgeBasesPage,
	knowledgeBasesQueryOptions,
	knowledgeBasesSearchSchema,
} from "@/features/knowledge-bases";

export const Route = createFileRoute("/knowledge-bases/")({
	validateSearch: knowledgeBasesSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(benchmarksQueryOptions());
	},
	component: KnowledgeBasesRoute,
});

function KnowledgeBasesRoute() {
	return (
		<KnowledgeBasesPage
			search={Route.useSearch()}
			benchmarks={<BenchmarkCatalog />}
		/>
	);
}
