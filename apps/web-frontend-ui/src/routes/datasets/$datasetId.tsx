import { createFileRoute } from "@tanstack/react-router";

import { DatasetEditorPage, datasetQueryOptions } from "@/features/datasets";

export const Route = createFileRoute("/datasets/$datasetId")({
	loader: ({ context: { queryClient }, params: { datasetId } }) => {
		void queryClient.prefetchQuery(datasetQueryOptions(datasetId));
	},
	component: DatasetRoute,
});

function DatasetRoute() {
	const { datasetId } = Route.useParams();
	return <DatasetEditorPage key={datasetId} datasetId={datasetId} />;
}
