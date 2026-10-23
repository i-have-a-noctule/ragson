import { Label as LabelPrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "@/shared/lib/cn";

function Label({
	className,
	...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
	return (
		<LabelPrimitive.Root
			data-slot="label"
			className={cn("field-label", className)}
			{...props}
		/>
	);
}

export { Label };
