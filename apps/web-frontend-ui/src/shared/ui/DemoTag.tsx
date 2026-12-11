import { isDemoRecord } from "@/shared/lib/demo-records";
import { SparklesIcon } from "@/shared/ui/icons";

export function DemoTag({ recordId }: { recordId: string }) {
	if (!isDemoRecord(recordId)) return null;
	return (
		<span className="tag tag-demo">
			<SparklesIcon size={12} aria-hidden="true" />
			Demo
		</span>
	);
}
