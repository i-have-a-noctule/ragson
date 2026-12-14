import type { ReactNode } from "react";
import type { components } from "@/shared/api/schema.gen";
import {
	AlertIcon,
	CheckIcon,
	ClockIcon,
	MinusIcon,
	RefreshIcon,
} from "@/shared/ui/icons";

type RunStatus = components["schemas"]["RunStatus"];

const DEFAULT_LABELS: Record<RunStatus, string> = {
	pending: "Queued",
	running: "Running",
	done: "Done",
	failed: "Failed",
	cancelled: "Cancelled",
};

const STATUS_MARKERS: Record<RunStatus, ReactNode> = {
	pending: <ClockIcon aria-hidden="true" />,
	running: <RefreshIcon aria-hidden="true" />,
	done: <CheckIcon aria-hidden="true" />,
	failed: <AlertIcon aria-hidden="true" />,
	cancelled: <MinusIcon aria-hidden="true" />,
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
