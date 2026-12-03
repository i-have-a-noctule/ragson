import type { LucideIcon } from "lucide-react";
import { Label as LabelPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/cn";

function Label({
	className,
	icon: Icon,
	children,
	...props
}: React.ComponentProps<typeof LabelPrimitive.Root> & { icon?: LucideIcon }) {
	return (
		<LabelPrimitive.Root
			data-slot="label"
			className={cn("field-label", className)}
			{...props}
		>
			{Icon && <Icon className="field-label-icon" aria-hidden="true" />}
			{children}
		</LabelPrimitive.Root>
	);
}

export { Label };
