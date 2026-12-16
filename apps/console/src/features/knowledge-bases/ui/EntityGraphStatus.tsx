import { Link } from "@tanstack/react-router";
import { Button } from "@/shared/ui/button";
import {
	ArrowRightIcon,
	type IconComponent,
	PlayIcon,
	PlusIcon,
	RefreshIcon,
} from "@/shared/ui/icons";
import { StatusPill } from "@/shared/ui/StatusPill";
import {
	describeEntityGraphSize,
	ENTITY_GRAPH_ACTION_LABELS,
	ENTITY_GRAPH_STATUS_LABELS,
	type EntityGraphAction,
	type EntityGraphStatus,
	type EntityGraphSummary,
	entityGraphAction,
	entityGraphSearchOf,
} from "../model/entity-graph";
import type { IndexInfo } from "../model/knowledge-base-types";

/** Only Failed is a failure: a graph that is not built or is out of date stays neutral. */
const PILL_STATUS = {
	not_built: "pending",
	extracting: "pending",
	out_of_date: "pending",
	building: "running",
	ready: "done",
	failed: "failed",
} as const satisfies Record<EntityGraphStatus, string>;

const ACTION_ICONS: Record<EntityGraphAction, IconComponent> = {
	add: PlusIcon,
	continue: PlayIcon,
	update: RefreshIcon,
};

export function EntityGraphStatusPill({
	status,
}: {
	status: EntityGraphStatus;
}) {
	return (
		<StatusPill
			status={PILL_STATUS[status]}
			label={ENTITY_GRAPH_STATUS_LABELS[status]}
		/>
	);
}

function EntityGraphLink({
	index,
	graph,
}: {
	index: IndexInfo;
	graph: EntityGraphSummary;
}) {
	const action = entityGraphAction(graph);
	const ActionIcon = action && ACTION_ICONS[action];
	return (
		<Button asChild variant="text">
			<Link
				to="/knowledge-bases/entity-graph"
				search={entityGraphSearchOf(index)}
			>
				{ActionIcon && <ActionIcon size={14} aria-hidden="true" />}
				{action ? ENTITY_GRAPH_ACTION_LABELS[action] : "Open"}
				{!action && <ArrowRightIcon size={14} aria-hidden="true" />}
			</Link>
		</Button>
	);
}

/** The entity graph of one index: its state, its size and the one action that it needs. */
export function EntityGraphStatusCell({ index }: { index: IndexInfo }) {
	const graph = index.entity_graph;
	if (!graph)
		return <span className="data-table-meta">After the index is ready</span>;
	return (
		<>
			<EntityGraphStatusPill status={graph.status} />
			{graph.status === "ready" && (
				<p className="data-table-meta">{describeEntityGraphSize(graph)}</p>
			)}
			<p>
				<EntityGraphLink index={index} graph={graph} />
			</p>
		</>
	);
}
