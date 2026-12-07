import { LogIn, Terminal, UserRound } from "lucide-react";
import { type SyntheticEvent, useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { useSignIn } from "../api/auth-mutations";
import { type AuthFailure, signInFailure } from "../model/auth-failures";
import { safeRedirectPath } from "../model/auth-redirect";
import { formText } from "../model/form-values";
import { AuthFailureAlert } from "./AuthFailureAlert";
import { AuthLayout } from "./AuthLayout";
import { PasswordField } from "./PasswordField";

/** A gate screen outside the three navigation levels: no shell, no Back. */
export function SignInPage({ redirect }: { redirect?: string }) {
	const signIn = useSignIn();
	const [failure, setFailure] = useState<AuthFailure | null>(null);

	async function submit(event: SyntheticEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setFailure(null);
		try {
			await signIn.mutateAsync({
				username: formText(form, "username"),
				password: formText(form, "password"),
			});
			window.location.assign(safeRedirectPath(redirect));
		} catch (cause) {
			setFailure(signInFailure(cause));
		}
	}

	return (
		<AuthLayout
			title="Sign in"
			description="Use the admin account of this console."
		>
			{failure && <AuthFailureAlert failure={failure} />}
			<form
				className="record-form auth-form"
				noValidate
				onSubmit={(event) => void submit(event)}
			>
				<div className="field">
					<Label htmlFor="sign-in-username" icon={UserRound}>
						Username
					</Label>
					<Input
						id="sign-in-username"
						name="username"
						autoComplete="username"
						spellCheck={false}
						required
					/>
				</div>
				<PasswordField
					id="sign-in-password"
					name="password"
					label="Password"
					autoComplete="current-password"
				/>
				<Button
					type="submit"
					variant="primary"
					className="auth-submit"
					disabled={signIn.isPending}
					aria-busy={signIn.isPending || undefined}
				>
					<LogIn size={16} aria-hidden="true" />
					{signIn.isPending ? "Signing in" : "Sign in"}
				</Button>
			</form>
			<p className="auth-footnote">
				<Terminal size={14} aria-hidden="true" />
				<span>
					Forgot the password? Run <code>make admin-reset-password</code> on the
					server.
				</span>
			</p>
		</AuthLayout>
	);
}
