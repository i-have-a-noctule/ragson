import { createFileRoute } from "@tanstack/react-router";

import {
	experimentsQueryOptions,
	TestsetExperiments,
} from "@/features/experiments";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import {
	TestsetEditorPage,
	testsetDetailSearchSchema,
	testsetQueryOptions,
} from "@/features/testsets";

export const Route = createFileRoute("/testsets/$testsetId")({
	validateSearch: testsetDetailSearchSchema,
	loader: ({ context: { queryClient }, params: { testsetId } }) => {
		void queryClient.prefetchQuery(testsetQueryOptions(testsetId));
		void queryClient.prefetchQuery(knowledgeBasesQueryOptions());
		void queryClient.prefetchQuery(experimentsQueryOptions());
	},
	component: TestsetRoute,
});

function TestsetRoute() {
	const { testsetId } = Route.useParams();
	return (
		<TestsetEditorPage
			key={testsetId}
			testsetId={testsetId}
			search={Route.useSearch()}
			experiments={<TestsetExperiments testsetId={testsetId} />}
		/>
	);
}
