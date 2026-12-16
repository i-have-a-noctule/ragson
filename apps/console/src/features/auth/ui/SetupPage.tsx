import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useLayoutEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { TerminalIcon, UserPlusIcon, UserRoundIcon } from "@/shared/ui/icons";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionCheckbox } from "@/shared/ui/OptionCheckbox";
import { useSetUpAdmin } from "../api/auth-mutations";
import { authQueries } from "../api/auth-queries";
import { type AuthFailure, setupFailure } from "../model/auth-failures";
import { SETUP_PATH, WELCOME_PATH } from "../model/auth-redirect";
import {
	PASSWORD_HINT,
	passwordProblem,
	usernameProblem,
} from "../model/credential-rules";
import { formText } from "../model/form-values";
import { rememberDeviceLabel } from "../model/remember-device";
import { setupTokenFromLink } from "../model/setup-link";
import { AuthFailureAlert } from "./AuthFailureAlert";
import { AuthLayout } from "./AuthLayout";
import { PasswordField } from "./PasswordField";
import { SetupTokenField } from "./SetupTokenField";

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
	const [rememberDevice, setRememberDevice] = useState(true);
	const rememberDeviceDays = useQuery(authQueries.session()).data
		?.remember_device_days;
	const [pastedToken, setPastedToken] = useState("");
	const [linkToken, setLinkToken] = useState<string | null>(null);
	const navigate = useNavigate();
	const { hash } = useLocation();

	// The token leaves the address bar and the browser history as soon as the screen has it. A
	// newer link opened in this tab only changes the hash, so it replaces the older token here.
	useLayoutEffect(() => {
		const token = setupTokenFromLink(`#${hash}`);
		if (token === null) return;
		setLinkToken(token);
		setFailure(null);
		void navigate({ to: SETUP_PATH, replace: true });
	}, [hash, navigate]);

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
				setup_token: linkToken ?? pastedToken.trim(),
				username,
				password,
				remember_device: rememberDevice,
			});
			window.location.assign(WELCOME_PATH);
		} catch (cause) {
			setFailure(setupFailure(cause));
		}
	}

	return (
		<AuthLayout
			title="Create the admin account"
			description={
				linkToken === null
					? "Open the setup link from the terminal, or paste it here. Then choose a username and a password."
					: "Choose a username and a password."
			}
		>
			{failure && <AuthFailureAlert failure={failure} />}
			<form
				className="record-form auth-form"
				noValidate
				onSubmit={(event) => void submit(event)}
			>
				{linkToken === null && (
					<SetupTokenField
						id={FIELD.setupToken}
						token={pastedToken}
						onTokenChange={setPastedToken}
					/>
				)}
				<div className="field">
					<Label htmlFor="setup-username" icon={UserRoundIcon}>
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
				<OptionCheckbox
					id="setup-remember-device"
					title={rememberDeviceLabel(rememberDeviceDays)}
					checked={rememberDevice}
					onCheckedChange={setRememberDevice}
				/>
				<Button
					type="submit"
					variant="primary"
					className="auth-submit"
					disabled={setUpAdmin.isPending}
					aria-busy={setUpAdmin.isPending || undefined}
				>
					<UserPlusIcon size={16} aria-hidden="true" />
					{setUpAdmin.isPending ? "Creating" : "Create admin account"}
				</Button>
			</form>
			{linkToken === null && (
				<p className="auth-footnote">
					<TerminalIcon size={14} aria-hidden="true" />
					<span>
						The terminal prints the setup link when Ragson starts. After{" "}
						<code>make up</code>, <code>make logs</code> shows it again.
					</span>
				</p>
			)}
		</AuthLayout>
	);
}
