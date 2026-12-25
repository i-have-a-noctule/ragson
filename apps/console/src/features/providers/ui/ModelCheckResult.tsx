import { formatMs } from "@/shared/lib/format";
import { CheckError } from "@/shared/ui/CheckError";
import { MessageSquareTextIcon } from "@/shared/ui/icons";
import { CONNECTION_FAILURE_COPY } from "../model/connection-failures";
import type { ConnectionCheck } from "../model/provider-types";

/** The outcome of one check: its time and answer, or why it failed. */
export function ModelCheckResult({ check }: { check: ConnectionCheck }) {
	if (!check.succeeded)
		return (
			<>
				<span className="status-pill" data-status="failed">
					Failed
				</span>
				{check.error && (
					<CheckError
						error={check.error}
						cause={
							check.failure_cause
								? CONNECTION_FAILURE_COPY[check.failure_cause]
								: undefined
						}
					/>
				)}
			</>
		);
	return (
		<>
			<span className="count">
				{check.latency_ms != null ? formatMs(check.latency_ms) : "reachable"}
			</span>
			{check.answer != null && (
				<p className="check-answer">
					<MessageSquareTextIcon size={14} aria-hidden="true" />
					<span>
						Answer: <q>{check.answer || "(empty)"}</q>
					</span>
				</p>
			)}
		</>
	);
}
