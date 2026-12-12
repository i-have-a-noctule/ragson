/**
 * The source of one Ragson icon on the 24 px grid. ICONS.md at the repo root holds the rules that
 * every drawing follows (the brim, the crown, one signal part).
 */
export type IconPartRole = "shape" | "line" | "detail";

export interface IconPart {
	d: string;
	role: IconPartRole;
	signal: boolean;
}

export interface IconDrawing {
	name: string;
	signalTone?: "error";
	parts: IconPart[];
}

/** Below this size the signal part keeps the text colour: a violet part that small reads as noise. */
export const SIGNAL_MIN_SIZE = 20;

export function signalShowsAt(size: number | string | undefined): boolean {
	if (size === undefined) return false;
	const pixels = typeof size === "number" ? size : Number.parseFloat(size);
	return pixels >= SIGNAL_MIN_SIZE;
}
