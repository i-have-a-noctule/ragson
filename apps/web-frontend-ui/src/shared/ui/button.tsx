import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/cn";

const BUTTON_VARIANT_CLASSES = {
	primary: "btn btn-primary",
	quiet: "btn btn-quiet",
	link: "btn btn-link",
	text: "text-btn",
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASSES;

function Button({
	className,
	variant = "quiet",
	asChild = false,
	...props
}: React.ComponentProps<"button"> & {
	variant?: ButtonVariant;
	asChild?: boolean;
}) {
	const Comp = asChild ? Slot.Root : "button";
	return (
		<Comp
			data-slot="button"
			data-variant={variant}
			className={cn(BUTTON_VARIANT_CLASSES[variant], className)}
			{...props}
		/>
	);
}

export { Button, type ButtonVariant };
