import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";

export function UnreachableServerAlert({ onRetry }: { onRetry: () => void }) {
	return (
		<Alert>
			<strong>The MCP server is not running</strong>
			<span>
				Start it with <code>make dev-mcp</code>, or start the whole stack with{" "}
				<code>make up</code>. Every host keeps its history.
			</span>
			<Button type="button" variant="quiet" onClick={onRetry}>
				Try again
			</Button>
		</Alert>
	);
}
