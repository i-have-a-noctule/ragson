import { ESTIMATED_COST_NOTE } from "../model/estimated-cost";

/** Under each view that shows a cost with the ≈ mark. */
export function EstimatedCostNote({ isShown }: { isShown: boolean }) {
	return isShown ? <p className="hint">{ESTIMATED_COST_NOTE}</p> : null;
}
