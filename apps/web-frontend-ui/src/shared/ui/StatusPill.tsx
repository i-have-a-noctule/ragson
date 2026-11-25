import { Check, CircleAlert, Clock, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import type { components } from "@/shared/api/schema.gen";

type RunStatus = components["schemas"]["RunStatus"];

const DEFAULT_LABELS: Record<RunStatus, string> = {
	pending: "Queued",
	running: "Running",
	done: "Done",
	failed: "Failed",
};

const STATUS_MARKERS: Record<RunStatus, ReactNode> = {
	pending: <Clock aria-hidden="true" />,
	running: <RefreshCw aria-hidden="true" />,
	done: <Check aria-hidden="true" />,
	failed: <CircleAlert aria-hidden="true" />,
};

interface StatusPillProps {
	status: RunStatus;
	label?: string;
	showsMarker?: boolean;
}

export function StatusPill({
	status,
	label,
	showsMarker = true,
}: StatusPillProps) {
	return (
		<span className="status-pill" data-status={status}>
			{showsMarker && STATUS_MARKERS[status]}
			{label ?? DEFAULT_LABELS[status]}
		</span>
	);
}

export const runStatusMarker = (status: RunStatus) => STATUS_MARKERS[status];
