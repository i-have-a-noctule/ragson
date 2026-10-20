import { Check, CircleAlert, Lock } from "lucide-react";
import type { ReactNode } from "react";
import type { components } from "@/shared/api/schema.gen";
import type { ConnectionState } from "../model/provider-types";

type RunStatus = components["schemas"]["RunStatus"];

const STATE_LABELS: Record<ConnectionState, string> = {
	unverified: "Not tested",
	ok: "Working",
	degraded: "Partly working",
	failing: "Failing",
	locked: "Locked",
	unsupported: "Unsupported version",
};

const STATE_PILL_STATUS: Record<ConnectionState, RunStatus> = {
	unverified: "pending",
	ok: "done",
	degraded: "failed",
	failing: "failed",
	locked: "pending",
	unsupported: "failed",
};

const STATE_MARKERS: Record<ConnectionState, ReactNode> = {
	unverified: null,
	ok: <Check aria-hidden="true" />,
	degraded: <CircleAlert aria-hidden="true" />,
	failing: <CircleAlert aria-hidden="true" />,
	locked: <Lock aria-hidden="true" />,
	unsupported: <CircleAlert aria-hidden="true" />,
};

export function StatusLight({ state }: { state: ConnectionState }) {
	return (
		<span className="status-light" data-state={state}>
			<span className="sr-only">{STATE_LABELS[state]}</span>
		</span>
	);
}

export function StatusBadge({ state }: { state: ConnectionState }) {
	return (
		<span className="status-pill" data-status={STATE_PILL_STATUS[state]}>
			{STATE_MARKERS[state]}
			{STATE_LABELS[state]}
		</span>
	);
}
