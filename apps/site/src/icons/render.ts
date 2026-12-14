import { ICON_DRAWINGS, type IconName } from "./icon-drawings";

const SIGNAL_MIN_SIZE = 20;

/** The SVG markup of one icon. The signal part shows only at 20px and larger (ICONS.md). */
export function iconSvg(name: IconName, { size, className = "" }: { size?: number; className?: string } = {}): string {
	const drawing = ICON_DRAWINGS[name];
	const signal = size !== undefined && size >= SIGNAL_MIN_SIZE ? ' data-signal="on"' : "";
	const tone = "signalTone" in drawing ? ` data-signal-tone="${drawing.signalTone}"` : "";
	const dimensions = size ? ` width="${size}" height="${size}"` : "";
	const paths = drawing.parts
		.map((part) => {
			const classes = part.signal ? `icon-signal${part.role === "shape" ? " icon-signal-shape" : ""}` : "";
			return `<path d="${part.d}"${classes ? ` class="${classes}" pathLength="1"` : ""}/>`;
		})
		.join("");
	return `<svg class="icon icon-${name} ${className}" viewBox="0 0 24 24"${dimensions} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${signal}${tone}>${paths}</svg>`;
}
