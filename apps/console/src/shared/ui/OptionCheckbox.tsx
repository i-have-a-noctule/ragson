import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { CheckIcon } from "@/shared/ui/icons";

interface OptionCheckboxProps {
	title: ReactNode;
	meta?: ReactNode;
	checked: boolean;
	disabled?: boolean;
	tooltip?: string;
	isLight?: boolean;
	className?: string;
	id?: string;
	describedBy?: string;
	onCheckedChange: (checked: boolean) => void;
}

export function OptionCheckbox({
	title,
	meta,
	checked,
	disabled,
	tooltip,
	isLight,
	className,
	id,
	describedBy,
	onCheckedChange,
}: OptionCheckboxProps) {
	return (
		<label
			className={cn("option", isLight && "option-light", className)}
			title={tooltip}
		>
			<input
				type="checkbox"
				id={id}
				checked={checked}
				disabled={disabled}
				aria-describedby={describedBy}
				onChange={(event) => onCheckedChange(event.target.checked)}
			/>
			<span className="option-box" aria-hidden="true">
				<CheckIcon />
			</span>
			<span className="option-text">
				<span className="option-title">{title}</span>
				{meta && <span className="option-meta">{meta}</span>}
			</span>
		</label>
	);
}
