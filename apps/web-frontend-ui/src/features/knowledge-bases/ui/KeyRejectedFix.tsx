import { Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";

/** A rejected API key is fixed on its connection in Models, so the failure links there. */
export function KeyRejectedFix() {
	return (
		<Button asChild variant="text">
			<Link to="/providers" search={{ section: "connections" }}>
				Fix the key in Models
			</Link>
		</Button>
	);
}
