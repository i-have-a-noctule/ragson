import { Alert } from "./Alert";
import { Button } from "./button";
import { ArrowLeftIcon, ArrowRightIcon } from "./icons";

interface UnsavedWorkAlertProps {
	/** What is not saved, and what the user loses. */
	children: string;
	onStay: () => void;
	onLeave: () => void;
}

/** Asks before a navigation throws unsaved work away (DESIGN.md section 8). */
export function UnsavedWorkAlert({
	children,
	onStay,
	onLeave,
}: UnsavedWorkAlertProps) {
	return (
		<Alert tone="notice">
			<span>{children}</span>
			<span className="run-actions">
				<Button type="button" variant="quiet" onClick={onStay}>
					<ArrowLeftIcon size={14} aria-hidden="true" />
					Stay here
				</Button>
				<Button type="button" variant="quiet" tone="danger" onClick={onLeave}>
					<ArrowRightIcon size={14} aria-hidden="true" />
					Leave without saving
				</Button>
			</span>
		</Alert>
	);
}
