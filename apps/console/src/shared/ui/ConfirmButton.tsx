import { useState } from "react";
import {
	Button,
	type ButtonTone,
	type ButtonVariant,
} from "@/shared/ui/button";
import type { IconComponent } from "@/shared/ui/icons";

interface ConfirmButtonProps {
	label: string;
	confirmLabel: string;
	confirmNote?: string;
	variant?: Exclude<ButtonVariant, "icon">;
	tone?: ButtonTone;
	icon?: IconComponent;
	/** A leading icon next to the label, for a labelled button (a selection bar). */
	labelIcon?: IconComponent;
	title?: string;
	disabled?: boolean;
	onConfirm: () => Promise<void>;
}

// With an icon it rests as an icon button (rung 5) and opens into its confirm label on the first click.
export function ConfirmButton({
	label,
	confirmLabel,
	confirmNote,
	variant = "quiet",
	tone,
	icon: Icon,
	labelIcon: LabelIcon,
	title,
	disabled,
	onConfirm,
}: ConfirmButtonProps) {
	const [isConfirming, setIsConfirming] = useState(false);
	const [isWorking, setIsWorking] = useState(false);
	const confirmAndRun = async () => {
		if (!isConfirming) {
			setIsConfirming(true);
			return;
		}
		setIsWorking(true);
		try {
			await onConfirm();
		} finally {
			setIsWorking(false);
			setIsConfirming(false);
		}
	};
	const restsAsIcon = Icon !== undefined && !isConfirming;
	return (
		<>
			<Button
				type="button"
				variant={restsAsIcon ? "icon" : variant}
				tone={tone}
				title={title ?? (restsAsIcon ? label : undefined)}
				aria-label={restsAsIcon ? label : undefined}
				disabled={disabled || isWorking}
				aria-busy={isWorking || undefined}
				onBlur={() => setIsConfirming(false)}
				onClick={() => void confirmAndRun()}
			>
				{restsAsIcon ? <Icon aria-hidden="true" /> : null}
				{!restsAsIcon && LabelIcon ? (
					<LabelIcon size={14} aria-hidden="true" />
				) : null}
				{restsAsIcon ? null : isConfirming ? confirmLabel : label}
			</Button>
			{isConfirming && confirmNote && (
				<span className="hint" role="status">
					{confirmNote}
				</span>
			)}
		</>
	);
}
