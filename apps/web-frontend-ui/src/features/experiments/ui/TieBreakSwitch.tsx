import { ClockIcon, CoinsIcon } from "@/shared/ui/icons";
import type { TieBreak } from "../model/experiment-types";
import { TIE_BREAKS } from "../model/tie-break";

/** What decides a case two answers tie on; it changes every win rate on the view, so it sits by the tabs. */
export function TieBreakSwitch({
	tieBreak,
	onChange,
}: {
	tieBreak: TieBreak;
	onChange: (tieBreak: TieBreak) => void;
}) {
	return (
		<div
			className="segmented segmented-compact"
			role="radiogroup"
			aria-label="Ties go to"
		>
			{TIE_BREAKS.map((option) => (
				<label key={option.id}>
					<input
						type="radio"
						name="experiment_tie_break"
						checked={tieBreak === option.id}
						onChange={() => onChange(option.id)}
					/>
					{option.id === "latency" ? (
						<ClockIcon size={14} aria-hidden="true" />
					) : (
						<CoinsIcon size={14} aria-hidden="true" />
					)}
					{option.label}
				</label>
			))}
		</div>
	);
}
