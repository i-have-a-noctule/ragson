import { useNavigate } from "@tanstack/react-router";
import { type SyntheticEvent, useState } from "react";
import { BackLink } from "@/shared/ui/BackLink";
import { Button } from "@/shared/ui/button";
import { CheckIcon, KeyRoundIcon } from "@/shared/ui/icons";
import { PageHeader } from "@/shared/ui/PageHeader";
import { useChangePassword } from "../api/auth-mutations";
import {
	type AuthFailure,
	passwordChangeFailure,
} from "../model/auth-failures";
import { safeRedirectPath } from "../model/auth-redirect";
import type { AccountSearch } from "../model/auth-search";
import { PASSWORD_HINT, passwordProblem } from "../model/credential-rules";
import { formText } from "../model/form-values";
import { AuthFailureAlert } from "./AuthFailureAlert";
import { PasswordField } from "./PasswordField";

const FIELD = {
	currentPassword: "current-password",
	newPassword: "new-password",
	repeatedPassword: "repeated-password",
} as const;

/** Level 2, outside the seven sections: opened from the account menu, it returns to the screen in `from`. */
export function ChangePasswordPage({ search }: { search: AccountSearch }) {
	const changePassword = useChangePassword();
	const navigate = useNavigate();
	const returnPath = safeRedirectPath(search.from);
	const [failure, setFailure] = useState<AuthFailure | null>(null);
	const goBack = () => void navigate({ href: returnPath });

	async function submit(event: SyntheticEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const newPassword = formText(form, FIELD.newPassword);
		const formProblem = passwordProblem(
			newPassword,
			formText(form, FIELD.repeatedPassword),
		);
		if (formProblem) {
			setFailure({ title: "Check the new password", detail: formProblem });
			return;
		}
		setFailure(null);
		try {
			await changePassword.mutateAsync({
				current_password: formText(form, FIELD.currentPassword),
				new_password: newPassword,
			});
			goBack();
		} catch (cause) {
			setFailure(passwordChangeFailure(cause));
		}
	}

	return (
		<div className="workspace-section">
			<section className="intro" aria-labelledby="change-password-title">
				<BackLink href={returnPath} label="Back" />
				<PageHeader
					icon={KeyRoundIcon}
					title="Change password"
					titleId="change-password-title"
					description="This browser stays signed in. Every other browser signs out."
				/>
			</section>
			<form
				className="record-form account-password-form"
				noValidate
				onSubmit={(event) => void submit(event)}
			>
				{failure && <AuthFailureAlert failure={failure} />}
				<PasswordField
					id={FIELD.currentPassword}
					name={FIELD.currentPassword}
					label="Current password"
					autoComplete="current-password"
				/>
				<PasswordField
					id={FIELD.newPassword}
					name={FIELD.newPassword}
					label="New password"
					autoComplete="new-password"
					hint={PASSWORD_HINT}
				/>
				<PasswordField
					id={FIELD.repeatedPassword}
					name={FIELD.repeatedPassword}
					label="Repeat the new password"
					autoComplete="new-password"
				/>
				<div className="run-actions">
					<Button type="button" variant="quiet" onClick={goBack}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="primary"
						disabled={changePassword.isPending}
						aria-busy={changePassword.isPending || undefined}
					>
						<CheckIcon size={14} aria-hidden="true" />
						{changePassword.isPending ? "Saving" : "Save password"}
					</Button>
				</div>
			</form>
		</div>
	);
}
