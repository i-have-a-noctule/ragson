import { Fragment } from 'react';
import { typesForKind } from '@/lib/infrastructure/catalog';
import { INFRASTRUCTURE_KINDS, type InfrastructureTypeView } from '@/lib/infrastructure/schemas';

const MANAGED_SERVICE_LABEL = 'Managed service';

const versionLabel = (infrastructureType: InfrastructureTypeView) =>
	infrastructureType.minimum_server_version
		? `${infrastructureType.server_product} ${infrastructureType.minimum_server_version} or newer`
		: MANAGED_SERVICE_LABEL;

export function SupportedVersions({ infrastructureTypes }: { infrastructureTypes: InfrastructureTypeView[] }) {
	const orderedTypes = INFRASTRUCTURE_KINDS.flatMap((kind) => typesForKind(infrastructureTypes, kind));
	return (
		<section className="block" aria-labelledby="supported-versions-title">
			<div className="block-head">
				<h2 className="panel-title" id="supported-versions-title">
					Supported versions
				</h2>
				<p className="hint">Connections to older servers fail their test and cannot be made active.</p>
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
