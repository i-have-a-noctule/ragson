import type { ReactNode } from "react";

interface PickCardProps {
	name: string;
	value: string;
	checked: boolean;
	disabled?: boolean;
	/** A drawing across the top of the card. */
	art?: ReactNode;
	/** A vendor logo, an icon or a small drawing beside the title. */
	mark?: ReactNode;
	title: string;
	tag?: string;
	/** The library or the model behind the option, in the code face. */
	technology?: string;
	summary: string;
	facts?: readonly string[];
	onChoose: () => void;
	/** The cost of the option and its actions, outside the label so they keep their own click. */
	children?: ReactNode;
}

/** One option of the index builder: a radio as a card. */
export function PickCard({
	name,
	value,
	checked,
	disabled = false,
	art,
	mark,
	title,
	tag,
	technology,
	summary,
	facts = [],
	onChoose,
	children,
}: PickCardProps) {
	return (
		<div className="pick-card" data-marked={mark ? true : undefined}>
			{art && <div className="pick-card-art">{art}</div>}
			<label className="pick-card-choice">
				<input
					type="radio"
					name={name}
					value={value}
					checked={checked}
					disabled={disabled}
					onChange={onChoose}
				/>
				{mark && <span className="pick-card-mark">{mark}</span>}
				<span className="pick-card-title">
					{title}
					{tag && <span className="tag tag-changed">{tag}</span>}
				</span>
				{technology && (
					<span className="pick-card-technology">{technology}</span>
				)}
				<span className="pick-card-summary">{summary}</span>
				{facts.length > 0 && (
					<span className="pick-card-facts">
						{facts.map((fact) => (
							<span key={fact}>{fact}</span>
						))}
					</span>
				)}
			</label>
			{children && <div className="pick-card-foot">{children}</div>}
		</div>
	);
}
