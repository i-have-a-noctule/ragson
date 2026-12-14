import type * as React from "react";
import { cn } from "@/shared/lib/cn";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
	return (
		<textarea
			data-slot="textarea"
			className={cn("field-textarea", className)}
			{...props}
		/>
	);
}

export { Textarea };
