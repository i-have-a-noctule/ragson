import type { TieBreak } from "./experiment-types";

export const DEFAULT_TIE_BREAK: TieBreak = "latency";

/** The word that names who takes a tie: "the faster one wins". */
export const TIE_BREAKS: readonly {
	id: TieBreak;
	word: string;
	fact: string;
}[] = [
	{ id: "latency", word: "faster", fact: "Time" },
	{ id: "cost", word: "cheaper", fact: "Cost" },
];

export const tieWordOf = (tieBreak: TieBreak) =>
	tieBreak === "cost" ? "cheaper" : "faster";
