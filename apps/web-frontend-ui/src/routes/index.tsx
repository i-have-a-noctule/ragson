import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
	const health = useQuery({
		queryKey: ["health"],
		queryFn: async () => {
			const { data, response } = await api.GET("/health");
			if (!data) throw new Error(`Health check failed: ${response.status}`);
			return data;
		},
	});

	return (
		<main className="mx-auto flex max-w-xl flex-col gap-4 p-8">
			<h1 className="text-2xl font-medium text-[var(--text-strong)]">Ragson</h1>
			<p className="text-muted-foreground">
				Backend status:{" "}
				<span className="font-mono">
					{health.isPending
						? "checking"
						: (health.data?.status ?? "unreachable")}
				</span>
			</p>
			<Button
				className="self-start"
				onClick={() => health.refetch()}
				disabled={health.isFetching}
			>
				<RefreshCw />
				Check again
			</Button>
		</main>
	);
}
