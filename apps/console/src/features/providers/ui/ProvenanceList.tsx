import { roleLabel } from "../model/provider-roles";
import type { ProviderProvenance } from "../model/provider-types";

export function ProvenanceList({
	providers,
}: {
	providers: ProviderProvenance[] | undefined;
}) {
	if (!providers?.length) return null;
	return (
		<ul className="provenance-list" aria-label="Providers used">
			{providers.map((provenance) => (
				<li key={provenance.role} className="tag tag-mono">
					{roleLabel(provenance.role)}: {provenance.provider_type},{" "}
					{provenance.model}
					{provenance.via_fallback && " (fallback)"}
				</li>
			))}
		</ul>
	);
}
