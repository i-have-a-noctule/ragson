import { createRouter } from "@tanstack/react-router";

import { routeTree } from "@/routeTree.gen";
import { queryClient } from "./query-client";
import { AppShell } from "./shell/AppShell";

export const router = createRouter({
	routeTree,
	context: { queryClient },
	// The shell needs the router (links, the current section), so it wraps the matched routes.
	InnerWrap: AppShell,
	defaultPreload: "intent",
	defaultPreloadStaleTime: 0,
	scrollRestoration: true,
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
