import type * as React from "react";
import { cn } from "@/shared/lib/cn";

function Input({ className, ...props }: React.ComponentProps<"input">) {
	return (
		<input
			data-slot="input"
			className={cn("field-input", className)}
			{...props}
		/>
	);
}

export { Input };
