import type { ReactNode } from "react";
import { AlertIcon, InfoIcon } from "@/shared/ui/icons";

interface AlertProps {
	children: ReactNode;
	announces?: boolean;
	showsIcon?: boolean;
	/** `error` (default) is Coral, for what failed. `notice` is calm, for something the user should know that is not a failure. */
	tone?: "error" | "notice";
}

export function Alert({
	children,
	announces = true,
	showsIcon = true,
	tone = "error",
}: AlertProps) {
	const Icon = tone === "notice" ? InfoIcon : AlertIcon;
	return (
		<div
			className="alert"
			data-tone={tone === "notice" ? "notice" : undefined}
			role={announces ? (tone === "notice" ? "status" : "alert") : undefined}
		>
			{showsIcon && (
				<Icon className="alert-icon" size={16} aria-hidden="true" />
			)}
			<div className="alert-body">{children}</div>
		</div>
	);
}
