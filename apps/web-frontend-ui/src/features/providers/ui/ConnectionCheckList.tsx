import { formatMs } from "@/shared/lib/format";
import { CheckError } from "@/shared/ui/CheckError";
import { MessageSquareTextIcon } from "@/shared/ui/icons";
import { CONNECTION_FAILURE_COPY } from "../model/connection-failures";
import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	ConnectionCheck,
	ProviderCapability,
} from "../model/provider-types";

interface ConnectionCheckListProps {
	capabilities: ProviderCapability[];
	checks: ConnectionCheck[];
}

/** One row per capability: the model it was tested with, its answer or why it failed. */
export function ConnectionCheckList({
	capabilities,
	checks,
}: ConnectionCheckListProps) {
	const checksByCapability = new Map(
		checks.map((check) => [check.check_name, check]),
	);
	return (
		<ul className="inspector-checks">
			{capabilities.map((capability) => {
				const check = checksByCapability.get(capability);
				return (
					<li key={capability}>
						<span>{CAPABILITY_LABELS[capability]}</span>
						<code className="check-model">{check?.model ?? "Not tested"}</code>
						{check?.succeeded && (
							<span className="count">
								{check.latency_ms != null
									? formatMs(check.latency_ms)
									: "reachable"}
							</span>
						)}
						{check && !check.succeeded && (
							<span className="status-pill" data-status="failed">
								Failed
							</span>
						)}
						{check?.succeeded && check.answer != null && (
							<p className="check-answer">
								<MessageSquareTextIcon size={14} aria-hidden="true" />
								<span>
									Answer: <q>{check.answer || "(empty)"}</q>
								</span>
							</p>
						)}
						{check && !check.succeeded && check.error && (
							<CheckError
								error={check.error}
								cause={
									check.failure_cause
										? CONNECTION_FAILURE_COPY[check.failure_cause]
										: undefined
								}
							/>
						)}
					</li>
				);
			})}
		</ul>
	);
}
