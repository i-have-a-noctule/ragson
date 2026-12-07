import { createFileRoute } from "@tanstack/react-router";

import {
	TestsetsPage,
	testsetsQueryOptions,
	testsetsSearchSchema,
} from "@/features/testsets";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";

export const Route = createFileRoute("/testsets/")({
	validateSearch: testsetsSearchSchema,
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(testsetsQueryOptions());
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
	},
	component: TestsetsRoute,
});

function TestsetsRoute() {
	return <TestsetsPage search={Route.useSearch()} />;
}
