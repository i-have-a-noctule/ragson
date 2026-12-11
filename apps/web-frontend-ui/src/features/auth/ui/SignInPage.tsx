import { useQuery } from "@tanstack/react-query";
import { type SyntheticEvent, useState } from "react";
import { Button } from "@/shared/ui/button";
import { LogInIcon, UserRoundIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import { useSignIn } from "../api/auth-mutations";
import { authQueries } from "../api/auth-queries";
import { type AuthFailure, signInFailure } from "../model/auth-failures";
import { safeRedirectPath } from "../model/auth-redirect";
import { formText } from "../model/form-values";
import { rememberDeviceLabel } from "../model/remember-device";
import { AuthFailureAlert } from "./AuthFailureAlert";
import { AuthLayout } from "./AuthLayout";
import { PasswordField } from "./PasswordField";

const FIELD = {
	username: "username",
	password: "password",
} as const;

/** A gate screen outside the three navigation levels: no shell, no Back. */
export function SignInPage({ redirect }: { redirect?: string }) {
	const signIn = useSignIn();
	const [failure, setFailure] = useState<AuthFailure | null>(null);
	const [rememberDevice, setRememberDevice] = useState(true);
	const rememberDeviceDays = useQuery(authQueries.session()).data
		?.remember_device_days;

	async function submit(event: SyntheticEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setFailure(null);
		try {
			await signIn.mutateAsync({
				username: formText(form, FIELD.username),
				password: formText(form, FIELD.password),
				remember_device: rememberDevice,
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
					<Label htmlFor="sign-in-username" icon={UserRoundIcon}>
						Username
					</Label>
					<Input
						id="sign-in-username"
						name={FIELD.username}
						autoComplete="username"
						spellCheck={false}
						required
					/>
				</div>
				<PasswordField
					id="sign-in-password"
					name={FIELD.password}
					label="Password"
					autoComplete="current-password"
				/>
				<OptionCheckbox
					id="sign-in-remember-device"
					title={rememberDeviceLabel(rememberDeviceDays)}
					checked={rememberDevice}
					onCheckedChange={setRememberDevice}
				/>
				<Button
					type="submit"
					variant="primary"
					className="auth-submit"
					disabled={signIn.isPending}
					aria-busy={signIn.isPending || undefined}
				>
					<LogInIcon size={16} aria-hidden="true" />
					{signIn.isPending ? "Signing in" : "Sign in"}
				</Button>
			</form>
		</AuthLayout>
	);
}
