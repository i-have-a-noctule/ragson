import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";

export function UnreachableServerAlert({ onRetry }: { onRetry: () => void }) {
	return (
		<Alert>
			<strong>The MCP server is not running</strong>
			<span>
				Run <code>docker compose up -d</code> in the Ragson folder. Every host
				keeps its history.
			</span>
			<Button type="button" variant="quiet" onClick={onRetry}>
				Try again
			</Button>
		</Alert>
	);
}
