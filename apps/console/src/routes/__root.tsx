import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import {
	createRootRouteWithContext,
	Outlet,
	redirect,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { authQueries, authRedirectFor } from "@/features/auth";
import { Loader } from "@/shared/ui/Loader";

export interface RouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
	// The one awaited check (project-architecture.md, "Loading"): no screen renders before the
	// session is known. A failed check lets the screen show its own backend alert instead.
	beforeLoad: async ({ context, location }) => {
		const session = await context.queryClient
			.query(authQueries.session())
			.catch(() => null);
		const target = session ? authRedirectFor(session, location) : null;
		if (target) throw redirect(target);
	},
	component: RootComponent,
	// Shown from the first frame of a full page load until the session is known, so the app start
	// is never a blank screen. Later navigations keep the root match, so they never show it.
	pendingMs: 0,
	pendingMinMs: 0,
	pendingComponent: () => (
		<div className="app-starting">
			<Loader size="page" motion="merge" label="Checking the session" />
		</div>
	),
});

function RootComponent() {
	return (
		<>
			<Outlet />
			{import.meta.env.DEV && (
				<TanStackDevtools
					config={{ position: "bottom-right" }}
					plugins={[
						{
							name: "TanStack Router",
							render: <TanStackRouterDevtoolsPanel />,
						},
						{ name: "TanStack Query", render: <ReactQueryDevtoolsPanel /> },
					]}
				/>
			)}
		</>
	);
}
