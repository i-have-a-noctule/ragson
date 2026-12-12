import { createFileRoute } from "@tanstack/react-router";

import {
	infrastructureDefaultsQueryOptions,
	StoreChooserPage,
} from "@/features/infrastructure";

export const Route = createFileRoute("/infrastructure/stores/$kind")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(infrastructureDefaultsQueryOptions());
	},
	component: StoreChooserRoute,
});

function StoreChooserRoute() {
	const { kind } = Route.useParams();
	return <StoreChooserPage key={kind} kind={kind} />;
}
