import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

interface AlertProps {
	children: ReactNode;
	announces?: boolean;
	showsIcon?: boolean;
}

export function Alert({
	children,
	announces = true,
	showsIcon = true,
}: AlertProps) {
	return (
		<div className="alert" role={announces ? "alert" : undefined}>
			{showsIcon && (
				<CircleAlert className="alert-icon" size={16} aria-hidden="true" />
			)}
			<div className="alert-body">{children}</div>
		</div>
	);
}
