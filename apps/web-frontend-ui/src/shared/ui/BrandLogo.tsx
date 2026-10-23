import { cn } from "@/shared/lib/cn";

// "mono" marks are drawn in the current text color, so black ink stays visible on the dark theme.
export type BrandLogoTone = "mono" | "color";

export interface BrandLogoAsset {
	file: string;
	tone: BrandLogoTone;
}

const LOGO_DIRECTORY = "/logos";

interface BrandLogoProps {
	logo: BrandLogoAsset;
	className?: string;
}

export function BrandLogo({ logo, className }: BrandLogoProps) {
	const source = `${LOGO_DIRECTORY}/${logo.file}`;
	if (logo.tone === "color")
		return (
			<img
				className={cn("brand-logo", className)}
				src={source}
				alt=""
				aria-hidden="true"
			/>
		);
	return (
		<span
			className={cn("brand-logo", className)}
			data-tone="mono"
			style={{ "--brand-logo-url": `url("${source}")` }}
			aria-hidden="true"
		/>
	);
}
