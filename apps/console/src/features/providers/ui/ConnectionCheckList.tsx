import { CAPABILITY_LABELS } from "../model/provider-roles";
import type {
	ConnectionCheck,
	ProviderCapability,
} from "../model/provider-types";
import { ModelCheckResult } from "./ModelCheckResult";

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
						<code className="check-model">
							{check
								? (check.model ?? "Connection only, no model tested")
								: "Not tested"}
						</code>
						{check ? (
							<ModelCheckResult check={check} />
						) : (
							<p className="hint check-untested">
								No model to test yet. Choose a default model from this
								connection, then test it.
							</p>
						)}
					</li>
				);
			})}
		</ul>
	);
}
