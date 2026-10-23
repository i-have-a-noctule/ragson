import { useState } from "react";
import { Button, type ButtonVariant } from "@/shared/ui/button";

interface ConfirmButtonProps {
	label: string;
	confirmLabel: string;
	confirmNote?: string;
	variant?: ButtonVariant;
	title?: string;
	disabled?: boolean;
	onConfirm: () => Promise<void>;
}

export function ConfirmButton({
	label,
	confirmLabel,
	confirmNote,
	variant = "quiet",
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
	return (
		<>
			<Button
				type="button"
				variant={variant}
				title={title}
				disabled={disabled || isWorking}
				aria-busy={isWorking || undefined}
				onBlur={() => setIsConfirming(false)}
				onClick={() => void confirmAndRun()}
			>
				{isConfirming ? confirmLabel : label}
			</Button>
			{isConfirming && confirmNote && (
				<span className="hint" role="status">
					{confirmNote}
				</span>
			)}
		</>
	);
}
