import { createFileRoute } from "@tanstack/react-router";

import { SetupPage } from "@/features/auth";

export const Route = createFileRoute("/setup")({
	component: SetupPage,
});
