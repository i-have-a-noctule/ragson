import { Link } from "@tanstack/react-router";
import { PencilIcon } from "@/shared/ui/icons";
import type { Metric } from "../model/metrics";

interface EditPromptLinkProps {
	metric: Metric;
	/** The details page sends its name, so Back returns to it. */
	from?: "details";
}

/** Edits the prompt of a metric. A ready-made prompt never changes, so its form saves a new metric. */
export function EditPromptLink({ metric, from, ...link }: EditPromptLinkProps) {
	const content = (
		<>
			<PencilIcon size={14} aria-hidden="true" />
			Edit prompt
		</>
	);
	return metric.scorer === "ready_made" ? (
		<Link {...link} to="/evals/new" search={{ copyOf: metric.id, from }}>
			{content}
		</Link>
	) : (
		<Link
			{...link}
			to="/evals/$metricId/edit"
			params={{ metricId: metric.id }}
			search={{ from }}
		>
			{content}
		</Link>
	);
}
