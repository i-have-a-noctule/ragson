import { createFileRoute } from "@tanstack/react-router";

import { accountSearchSchema, ChangePasswordPage } from "@/features/auth";

export const Route = createFileRoute("/account/password")({
	validateSearch: accountSearchSchema,
	component: ChangePasswordRoute,
});

function ChangePasswordRoute() {
	return <ChangePasswordPage search={Route.useSearch()} />;
}
