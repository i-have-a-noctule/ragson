import { Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";
import { ArrowRightIcon } from "@/shared/ui/icons";

/** A rejected API key is fixed on its connection in Models, so the failure links there. */
export function KeyRejectedFix() {
	return (
		<Button asChild variant="text">
			<Link to="/providers" search={{ section: "connections" }}>
				Fix the key in Models
				<ArrowRightIcon size={14} aria-hidden="true" />
			</Link>
		</Button>
	);
}
