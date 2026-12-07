import { KeyRound, Terminal, UserPlus, UserRound } from "lucide-react";
import { type SyntheticEvent, useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { useSetUpAdmin } from "../api/auth-mutations";
import { type AuthFailure, setupFailure } from "../model/auth-failures";
import { SIGNED_IN_HOME } from "../model/auth-redirect";
import {
	PASSWORD_HINT,
	passwordProblem,
	usernameProblem,
} from "../model/credential-rules";
import { formText } from "../model/form-values";
import { AuthFailureAlert } from "./AuthFailureAlert";
import { AuthLayout } from "./AuthLayout";
import { PasswordField } from "./PasswordField";

const FIELD = {
	setupToken: "setup-token",
	username: "username",
	password: "password",
	repeatedPassword: "repeated-password",
} as const;

/** A gate screen outside the three navigation levels: the first run creates the admin. */
export function SetupPage() {
	const setUpAdmin = useSetUpAdmin();
	const [failure, setFailure] = useState<AuthFailure | null>(null);

	async function submit(event: SyntheticEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const username = formText(form, FIELD.username).trim();
		const password = formText(form, FIELD.password);
		const formProblem =
			usernameProblem(username) ??
			passwordProblem(password, formText(form, FIELD.repeatedPassword));
		if (formProblem) {
			setFailure({ title: "Check the account fields", detail: formProblem });
			return;
		}
		setFailure(null);
		try {
			await setUpAdmin.mutateAsync({
				setup_token: formText(form, FIELD.setupToken).trim(),
				username,
				password,
			});
			window.location.assign(SIGNED_IN_HOME);
		} catch (cause) {
			setFailure(setupFailure(cause));
		}
	}

	return (
		<AuthLayout
			title="Create the admin account"
			description="Paste the setup token from the server terminal, then choose a username and a password."
		>
			{failure && <AuthFailureAlert failure={failure} />}
			<form
				className="record-form auth-form"
				noValidate
				onSubmit={(event) => void submit(event)}
			>
				<div className="field">
					<Label htmlFor={FIELD.setupToken} icon={KeyRound}>
						Setup token
					</Label>
					<Input
						id={FIELD.setupToken}
						name={FIELD.setupToken}
						className="auth-token-input"
						autoComplete="off"
						spellCheck={false}
						placeholder="Paste the token"
						required
					/>
				</div>
				<div className="field">
					<Label htmlFor="setup-username" icon={UserRound}>
						Username
					</Label>
					<Input
						id="setup-username"
						name={FIELD.username}
						autoComplete="username"
						spellCheck={false}
						required
					/>
				</div>
				<PasswordField
					id="setup-password"
					name={FIELD.password}
					label="Password"
					autoComplete="new-password"
					hint={PASSWORD_HINT}
				/>
				<PasswordField
					id="setup-repeated-password"
					name={FIELD.repeatedPassword}
					label="Repeat the password"
					autoComplete="new-password"
				/>
				<Button
					type="submit"
					variant="primary"
					className="auth-submit"
					disabled={setUpAdmin.isPending}
					aria-busy={setUpAdmin.isPending || undefined}
				>
					<UserPlus size={16} aria-hidden="true" />
					{setUpAdmin.isPending ? "Creating" : "Create admin account"}
				</Button>
			</form>
			<p className="auth-footnote">
				<Terminal size={14} aria-hidden="true" />
				<span>
					The server prints the setup token in its terminal when it starts. A
					restart prints a new token.
				</span>
			</p>
		</AuthLayout>
	);
}
