import { Fragment } from "react";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import {
	INFRASTRUCTURE_KINDS,
	typesForKind,
	versionLabel,
} from "../model/infrastructure-catalog";
import type { InfrastructureTypeView } from "../model/infrastructure-types";

export function SupportedVersions({
	infrastructureTypes,
}: {
	infrastructureTypes: InfrastructureTypeView[];
}) {
	const orderedTypes = INFRASTRUCTURE_KINDS.flatMap((kind) =>
		typesForKind(infrastructureTypes, kind),
	);
	return (
		<Collapsible>
			<CollapsibleTrigger>Supported versions</CollapsibleTrigger>
			<CollapsibleContent>
				<p className="hint">
					Connections to older servers fail their test and cannot be made
					active.
				</p>
				<dl className="kv">
					{orderedTypes.map((infrastructureType) => (
						<Fragment key={infrastructureType.infrastructure_type}>
							<dt>{infrastructureType.display_name}</dt>
							<dd>{versionLabel(infrastructureType)}</dd>
						</Fragment>
					))}
				</dl>
			</CollapsibleContent>
		</Collapsible>
	);
}
