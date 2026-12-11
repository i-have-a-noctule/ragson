import { useState } from "react";
import { IconButton } from "@/shared/ui/IconButton";
import { EyeIcon, EyeOffIcon, LockIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

interface PasswordFieldProps {
	id: string;
	name: string;
	label: string;
	autoComplete: "current-password" | "new-password";
	hint?: string;
}

export function PasswordField({
	id,
	name,
	label,
	autoComplete,
	hint,
}: PasswordFieldProps) {
	const [isRevealed, setIsRevealed] = useState(false);
	const hintId = hint ? `${id}-hint` : undefined;
	return (
		<div className="field">
			<Label htmlFor={id} icon={LockIcon}>
				{label}
			</Label>
			<div className="password-input">
				<Input
					id={id}
					name={name}
					type={isRevealed ? "text" : "password"}
					autoComplete={autoComplete}
					aria-describedby={hintId}
					required
				/>
				<IconButton
					icon={isRevealed ? EyeOffIcon : EyeIcon}
					label={isRevealed ? "Hide password" : "Show password"}
					aria-pressed={isRevealed}
					onClick={() => setIsRevealed(!isRevealed)}
				/>
			</div>
			{hint && (
				<p className="hint" id={hintId}>
					{hint}
				</p>
			)}
		</div>
	);
}
