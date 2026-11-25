import { ShieldCheck } from "lucide-react";
import { Fragment } from "react";
import { Panel } from "@/shared/ui/Panel";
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
		<Panel
			icon={ShieldCheck}
			title="Version support"
			titleId="version-support-title"
			span={3}
		>
			<dl className="kv">
				{orderedTypes.map((infrastructureType) => (
					<Fragment key={infrastructureType.infrastructure_type}>
						<dt>{infrastructureType.display_name}</dt>
						<dd>{versionLabel(infrastructureType)}</dd>
					</Fragment>
				))}
			</dl>
			<p className="mc-sub">
				Connections to older servers fail their test and cannot be made active.
			</p>
		</Panel>
	);
}
