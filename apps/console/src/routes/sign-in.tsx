import { createFileRoute } from "@tanstack/react-router";

import { SignInPage, signInSearchSchema } from "@/features/auth";

export const Route = createFileRoute("/sign-in")({
	validateSearch: signInSearchSchema,
	component: SignInRoute,
});

function SignInRoute() {
	return <SignInPage redirect={Route.useSearch().redirect} />;
}
