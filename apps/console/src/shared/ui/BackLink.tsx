import { Link, type LinkProps } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";
import { ArrowLeftIcon } from "@/shared/ui/icons";

type BackLinkProps = Omit<LinkProps, "children"> & { label: string };

/** The way back from a child screen to its section: a quiet "← Section" link above the page header. */
export function BackLink({ label, ...link }: BackLinkProps) {
	return (
		<Button asChild variant="quiet" className="back-link">
			<Link {...link}>
				<ArrowLeftIcon size={14} aria-hidden="true" />
				{label}
			</Link>
		</Button>
	);
}
