import { Button } from "@/shared/ui/button";
import { EyeIcon } from "@/shared/ui/icons";

interface ExplainButtonProps {
	/** What the drawer explains, for the accessible name. */
	subject: string;
	onExplain: () => void;
}

/** Opens the animated explainer of one option in its drawer. */
export function ExplainButton({ subject, onExplain }: ExplainButtonProps) {
	return (
		<Button
			type="button"
			variant="text"
			aria-haspopup="dialog"
			aria-label={`See how it works: ${subject.toLowerCase()}`}
			onClick={onExplain}
		>
			<EyeIcon size={14} aria-hidden="true" />
			See how it works
		</Button>
	);
}
