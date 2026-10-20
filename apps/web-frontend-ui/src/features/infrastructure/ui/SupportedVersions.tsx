import { Fragment } from "react";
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
		<section className="block" aria-labelledby="supported-versions-title">
			<div className="block-head">
				<h2 className="panel-title" id="supported-versions-title">
					Supported versions
				</h2>
				<p className="hint">
					Connections to older servers fail their test and cannot be made
					active.
				</p>
			</div>
			<dl className="kv">
				{orderedTypes.map((infrastructureType) => (
					<Fragment key={infrastructureType.infrastructure_type}>
						<dt>{infrastructureType.display_name}</dt>
						<dd>{versionLabel(infrastructureType)}</dd>
					</Fragment>
				))}
			</dl>
		</section>
	);
}
