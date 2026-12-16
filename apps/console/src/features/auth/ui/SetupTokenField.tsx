import { useLayoutEffect, useRef, useState } from "react";
import { KeyRoundIcon } from "@/shared/ui/icons";

import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { setupTokenFromLink } from "../model/setup-link";
import { editedToken, maskedToken } from "../model/setup-token-mask";

interface SetupTokenFieldProps {
	id: string;
	token: string;
	onTokenChange: (token: string) => void;
}

/**
 * The setup token works once and creates the admin, so the field never shows it whole: only its
 * first and last four characters, enough to check that the right token was pasted.
 */
export function SetupTokenField({
	id,
	token,
	onTokenChange,
}: SetupTokenFieldProps) {
	const input = useRef<HTMLInputElement>(null);
	const [caret, setCaret] = useState<number | null>(null);
	// The masked value replaces what was typed, so the caret goes back where the edit left it.
	useLayoutEffect(() => {
		if (caret !== null && document.activeElement === input.current)
			input.current?.setSelectionRange(caret, caret);
	}, [caret]);
	return (
		<div className="field">
			<Label htmlFor={id} icon={KeyRoundIcon}>
				Setup link
			</Label>
			<Input
				ref={input}
				id={id}
				className="auth-token-input"
				autoComplete="off"
				spellCheck={false}
				placeholder="Paste the link from the terminal"
				required
				value={maskedToken(token)}
				onChange={(event) => {
					const edit = editedToken(
						token,
						event.target.value,
						event.target.selectionStart ?? event.target.value.length,
					);
					onTokenChange(setupTokenFromLink(edit.token) ?? edit.token);
					setCaret(edit.caret);
				}}
			/>
			<p className="hint">
				Only the first and last four characters of its token show.
			</p>
		</div>
	);
}
