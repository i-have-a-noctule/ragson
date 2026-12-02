import { Fragment } from "react";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/shared/ui/collapsible";
import { typesForKind, versionLabel } from "../model/infrastructure-catalog";
import type {
	InfrastructureKind,
	InfrastructureTypeView,
} from "../model/infrastructure-types";

export function SupportedVersions({
	kind,
	infrastructureTypes,
}: {
	kind: InfrastructureKind;
	infrastructureTypes: InfrastructureTypeView[];
}) {
	const kindTypes = typesForKind(infrastructureTypes, kind);
	if (kindTypes.length === 0) return null;
	return (
		<Collapsible className="supported-versions">
			<CollapsibleTrigger>
				Supported servers ({kindTypes.length})
			</CollapsibleTrigger>
			<CollapsibleContent>
				<dl className="kv">
					{kindTypes.map((infrastructureType) => (
						<Fragment key={infrastructureType.infrastructure_type}>
							<dt>{infrastructureType.display_name}</dt>
							<dd>{versionLabel(infrastructureType)}</dd>
						</Fragment>
					))}
				</dl>
				<p className="mc-sub">
					Connections to older servers fail their test and cannot be made
					active.
				</p>
			</CollapsibleContent>
		</Collapsible>
	);
}
