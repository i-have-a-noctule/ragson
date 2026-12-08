import { cn } from "@/shared/lib/cn";
import { BrandLogo } from "@/shared/ui/BrandLogo";
import { modelLogo } from "../model/provider-logos";
import type { ProviderType } from "../model/provider-types";

interface ModelNameProps {
	model: string;
	providerType?: ProviderType | null;
	className?: string;
}

/** A model id in mono with the mark of its maker or provider before it (DESIGN.md section 7, pickers). */
export function ModelName({ model, providerType, className }: ModelNameProps) {
	const logo = modelLogo(model, providerType);
	return (
		<span className={cn("model-name", className)}>
			{logo && <BrandLogo logo={logo} />}
			<span className="model-name-id">{model}</span>
		</span>
	);
}
