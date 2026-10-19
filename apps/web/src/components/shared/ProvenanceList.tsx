import { ROLE_LABELS, type ProviderProvenance, type ProviderRole } from '@/lib/providers/schemas';

const isProviderRole = (role: string): role is ProviderRole => role in ROLE_LABELS;

const roleLabel = (role: string) => (isProviderRole(role) ? ROLE_LABELS[role] : role);

export function ProvenanceList({ providers }: { providers: ProviderProvenance[] | undefined }) {
	if (!providers?.length) return null;
	return (
		<ul className="provenance-list" aria-label="Providers used">
			{providers.map((provenance) => (
				<li key={provenance.role} className="tag tag-mono">
					{roleLabel(provenance.role)}: {provenance.provider_type}, {provenance.model}
					{provenance.via_fallback && ' (fallback)'}
				</li>
			))}
		</ul>
	);
}
