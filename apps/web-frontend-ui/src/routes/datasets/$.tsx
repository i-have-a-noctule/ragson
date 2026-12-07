import { createFileRoute, redirect } from "@tanstack/react-router";

import { testsetHrefOf } from "@/features/testsets";

export const Route = createFileRoute("/datasets/$")({
	beforeLoad: ({ location }) => {
		throw redirect({ href: testsetHrefOf(location.href), replace: true });
	},
});
