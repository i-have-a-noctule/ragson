import { useState } from 'react';

interface ConfirmButtonProps {
	label: string;
	confirmLabel: string;
	disabled?: boolean;
	onConfirm: () => Promise<void>;
}

export function ConfirmButton({ label, confirmLabel, disabled, onConfirm }: ConfirmButtonProps) {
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
		<button
			type="button"
			className="btn btn-quiet"
			disabled={disabled || isWorking}
			aria-busy={isWorking || undefined}
			onBlur={() => setIsConfirming(false)}
			onClick={() => void confirmAndRun()}
		>
			{isConfirming ? confirmLabel : label}
		</button>
	);
}
