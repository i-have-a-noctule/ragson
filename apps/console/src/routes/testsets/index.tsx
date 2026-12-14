import { createFileRoute } from "@tanstack/react-router";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import {
	TestsetsPage,
	testsetsQueryOptions,
	testsetsSearchSchema,
} from "@/features/testsets";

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
