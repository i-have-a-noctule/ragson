import type { ReactNode } from "react";

interface ChoiceCardProps {
	name: string;
	value: string;
	checked: boolean;
	disabled?: boolean;
	icon: ReactNode;
	title: string;
	summary: string;
	facts: readonly string[];
	onChoose: () => void;
	children?: ReactNode;
}

export function ChoiceCard({
	name,
	value,
	checked,
	disabled = false,
	icon,
	title,
	summary,
	facts,
	onChoose,
	children,
}: ChoiceCardProps) {
	return (
		<div className="choice-card">
			<label className="choice-option">
				<input
					type="radio"
					name={name}
					value={value}
					checked={checked}
					disabled={disabled}
					onChange={onChoose}
				/>
				<span className="choice-title">
					{icon}
					{title}
				</span>
				<span className="choice-summary">{summary}</span>
				<span className="tags">
					{facts.map((fact) => (
						<span key={fact} className="tag">
							{fact}
						</span>
					))}
				</span>
			</label>
			{children}
		</div>
	);
}
