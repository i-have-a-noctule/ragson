import type { ReactNode } from "react";
import type { components } from "@/shared/api/schema.gen";
import { CONNECTION_STATE_LABELS } from "@/shared/lib/connection-status";
import { AlertIcon, CheckIcon, LockIcon } from "@/shared/ui/icons";
import type { ConnectionState } from "../model/provider-types";

type RunStatus = components["schemas"]["RunStatus"];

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
	ok: <CheckIcon aria-hidden="true" />,
	degraded: <AlertIcon aria-hidden="true" />,
	failing: <AlertIcon aria-hidden="true" />,
	locked: <LockIcon aria-hidden="true" />,
	unsupported: <AlertIcon aria-hidden="true" />,
};

export function StatusLight({ state }: { state: ConnectionState }) {
	return (
		<span className="status-light" data-state={state}>
			<span className="sr-only">{CONNECTION_STATE_LABELS[state]}</span>
		</span>
	);
}

export function StatusBadge({ state }: { state: ConnectionState }) {
	return (
		<span className="status-pill" data-status={STATE_PILL_STATUS[state]}>
			{STATE_MARKERS[state]}
			{CONNECTION_STATE_LABELS[state]}
		</span>
	);
}
