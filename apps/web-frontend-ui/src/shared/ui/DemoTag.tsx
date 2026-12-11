import { Sparkles } from "lucide-react";

import { isDemoRecord } from "@/shared/lib/demo-records";

export function DemoTag({ recordId }: { recordId: string }) {
	if (!isDemoRecord(recordId)) return null;
	return (
		<span className="tag tag-demo">
			<Sparkles size={12} aria-hidden="true" />
			Demo
		</span>
	);
}
