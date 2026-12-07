import { createFileRoute } from "@tanstack/react-router";

import { TestsetEditorPage, testsetQueryOptions } from "@/features/testsets";

export const Route = createFileRoute("/testsets/$testsetId")({
	loader: ({ context: { queryClient }, params: { testsetId } }) => {
		void queryClient.prefetchQuery(testsetQueryOptions(testsetId));
	},
	component: TestsetRoute,
});

function TestsetRoute() {
	const { testsetId } = Route.useParams();
	return <TestsetEditorPage key={testsetId} testsetId={testsetId} />;
}
