import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import {
	ExperimentDetailPage,
	experimentQueryOptions,
} from "@/features/experiments";

const experimentSearchSchema = z.object({
	baseline: z.string().optional(),
});

export const Route = createFileRoute("/experiments/$experimentId")({
	validateSearch: experimentSearchSchema,
	loader: ({ context: { queryClient }, params: { experimentId } }) => {
		void queryClient.prefetchQuery(experimentQueryOptions(experimentId));
	},
	component: ExperimentRoute,
});

function ExperimentRoute() {
	const { experimentId } = Route.useParams();
	const { baseline } = Route.useSearch();
	return (
		<ExperimentDetailPage
			experimentId={experimentId}
			baselineExperimentId={baseline}
		/>
	);
}
