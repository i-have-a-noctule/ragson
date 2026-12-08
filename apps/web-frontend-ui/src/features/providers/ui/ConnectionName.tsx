import { BrandLogo } from "@/shared/ui/BrandLogo";
import { PROVIDER_LOGOS } from "../model/provider-logos";
import type { ProviderConnectionView } from "../model/provider-types";

interface ConnectionNameProps {
	connection: Pick<ProviderConnectionView, "provider_type" | "display_name">;
}

/** A connection's name with its provider mark, for pickers. */
export function ConnectionName({ connection }: ConnectionNameProps) {
	return (
		<>
			<BrandLogo logo={PROVIDER_LOGOS[connection.provider_type]} />
			{connection.display_name}
		</>
	);
}
