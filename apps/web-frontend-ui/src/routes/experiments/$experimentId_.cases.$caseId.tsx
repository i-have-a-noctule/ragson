import { createFileRoute } from "@tanstack/react-router";

import {
	experimentQueryOptions,
	RunAuditPage,
	runAuditSearchSchema,
} from "@/features/experiments";
import { parameterCatalogQueryOptions } from "@/features/strategies";

export const Route = createFileRoute(
	"/experiments/$experimentId_/cases/$caseId",
)({
	validateSearch: runAuditSearchSchema,
	loader: ({ context: { queryClient }, params: { experimentId } }) => {
		void queryClient.prefetchQuery(experimentQueryOptions(experimentId));
		void queryClient.prefetchQuery(parameterCatalogQueryOptions());
	},
	component: RunAuditRoute,
});

function RunAuditRoute() {
	const { experimentId, caseId } = Route.useParams();
	return (
		<RunAuditPage
			experimentId={experimentId}
			caseId={caseId}
			search={Route.useSearch()}
		/>
	);
}
