import { Alert } from "@/shared/ui/Alert";
import type { AuthFailure } from "../model/auth-failures";

export function AuthFailureAlert({ failure }: { failure: AuthFailure }) {
	return (
		<Alert>
			<strong className="auth-failure-title">{failure.title}</strong>
			<span>{failure.detail}</span>
		</Alert>
	);
}
