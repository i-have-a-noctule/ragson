import type { LucideIcon, LucideProps } from "lucide-react";
import { forwardRef } from "react";

import { cn } from "@/shared/lib/cn";

import { type IconDrawing, signalShowsAt } from "./icon-drawing";

/**
 * Builds a Ragson icon that takes the same props as a lucide icon, so every `icon: LucideIcon` slot
 * accepts it. The signal part turns violet (coral for `signalTone: "error"`) at 20 px and larger,
 * set by `size` or by a CSS slot that draws at 20 px (`.page-head-icon`).
 */
export function createRagsonIcon(drawing: IconDrawing): LucideIcon {
	const Icon = forwardRef<SVGSVGElement, LucideProps>(function RagsonIcon(
		{
			size,
			color = "currentColor",
			strokeWidth = 1.5,
			className,
			children,
			"aria-label": label,
			...props
		},
		ref,
	) {
		const pixels = size ?? 24;
		return (
			<svg
				ref={ref}
				xmlns="http://www.w3.org/2000/svg"
				width={pixels}
				height={pixels}
				viewBox="0 0 24 24"
				fill="none"
				stroke={color}
				strokeWidth={strokeWidth}
				strokeLinecap="round"
				strokeLinejoin="round"
				role="img"
				aria-label={label}
				aria-hidden={label ? undefined : "true"}
				data-signal={signalShowsAt(size) ? "on" : undefined}
				data-signal-tone={drawing.signalTone}
				className={cn(
					"lucide ragson-icon",
					`ragson-icon-${drawing.name}`,
					className,
				)}
				{...props}
			>
				{drawing.parts.map((part) => (
					<path
						key={part.d}
						d={part.d}
						className={
							part.signal
								? cn(
										"icon-signal",
										part.role === "shape" && "icon-signal-shape",
									)
								: undefined
						}
					/>
				))}
				{children}
			</svg>
		);
	});
	Icon.displayName = drawing.name;
	return Icon;
}
