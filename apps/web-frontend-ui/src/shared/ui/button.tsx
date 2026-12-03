import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/cn";

// The weight ladder (DESIGN.md section 7, Buttons): pick the lightest weight that still reads.
const BUTTON_VARIANT_CLASSES = {
	primary: "btn btn-primary",
	secondary: "btn btn-secondary",
	quiet: "btn btn-quiet",
	text: "text-btn",
	icon: "btn btn-icon",
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANT_CLASSES;
type ButtonTone = "danger";

function Button({
	className,
	variant,
	tone,
	asChild = false,
	...props
}: React.ComponentProps<"button"> & {
	variant: ButtonVariant;
	tone?: ButtonTone;
	asChild?: boolean;
}) {
	const Comp = asChild ? Slot.Root : "button";
	return (
		<Comp
			data-slot="button"
			data-variant={variant}
			data-tone={tone}
			className={cn(BUTTON_VARIANT_CLASSES[variant], className)}
			{...props}
		/>
	);
}

export { Button, type ButtonTone, type ButtonVariant };
