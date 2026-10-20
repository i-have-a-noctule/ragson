import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono";
import "@/shared/styles/index.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";

import { queryClient } from "./query-client";
import { router } from "./router";

const rootElement = document.getElementById("app");

if (rootElement && !rootElement.innerHTML) {
	ReactDOM.createRoot(rootElement).render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
}
