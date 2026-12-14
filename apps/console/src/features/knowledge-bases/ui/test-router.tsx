import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

/** Gives a component under test the router context that its links need, without loading any route. */
export function WithRouter({ children }: { children: ReactNode }) {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	return (
		<RouterContextProvider router={router}>{children}</RouterContextProvider>
	);
}
