import type * as React from "react";
import { Button, type ButtonTone } from "@/shared/ui/button";
import type { IconComponent } from "@/shared/ui/icons";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/shared/ui/tooltip";

type IconButtonProps = Omit<
	React.ComponentProps<"button">,
	"children" | "aria-label"
> & {
	icon: IconComponent;
	label: string;
	tone?: ButtonTone;
};

/** Rung 5 of the weight ladder: a routine item action as an icon, named by its tooltip and aria-label. */
export function IconButton({
	icon: Icon,
	label,
	tone,
	type = "button",
	...props
}: IconButtonProps) {
	return (
		<TooltipProvider delayDuration={300}>
			<Tooltip>
				<TooltipTrigger asChild>
					<Button
						variant="icon"
						tone={tone}
						type={type}
						aria-label={label}
						{...props}
					>
						<Icon aria-hidden="true" />
					</Button>
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	);
}
