import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/shared/ui/button";

type BackLinkProps = Omit<LinkProps, "children"> & { label: string };

/** The way back from a child screen to its section: a quiet "← Section" link above the page header. */
export function BackLink({ label, ...link }: BackLinkProps) {
	return (
		<Button asChild variant="quiet" className="back-link">
			<Link {...link}>
				<ArrowLeft size={14} aria-hidden="true" />
				{label}
			</Link>
		</Button>
	);
}
