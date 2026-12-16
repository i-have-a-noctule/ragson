import { UsersIcon } from "@/shared/ui/icons";
import { Section } from "@/shared/ui/Section";
import type { ContenderIdentity } from "../model/contender-identity";
import { ContenderChangeTag, ContenderFacts } from "./ContenderIdentityCell";

/**
 * The key of the result screen: each contender once, by the marker and short name every view
 * shows, with its full name and its setup. Every other view names contenders only by that marker
 * and short name, so this is the one place that holds the whole of each.
 */
export function ContenderKey({
	identities,
}: {
	identities: ReadonlyMap<string, ContenderIdentity>;
}) {
	return (
		<Section
			icon={UsersIcon}
			title="Contenders"
			titleId="experiment-contender-key-title"
		>
			<ul className="contender-key">
				{[...identities].map(([contenderId, identity]) => (
					<li key={contenderId} className="contender-key-entry">
						<span className="contender-identity-name">
							<span className="contender-key-name">{identity.name}</span>
							<ContenderChangeTag identity={identity} />
						</span>
						{identity.fullName !== identity.shortLabel && (
							<span className="contender-key-full-name">
								{identity.fullName}
							</span>
						)}
						<ContenderFacts identity={identity} />
					</li>
				))}
			</ul>
		</Section>
	);
}
