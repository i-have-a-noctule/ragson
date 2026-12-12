import { StatusPill } from "@/shared/ui/StatusPill";
import type { KnowledgeBaseState } from "../model/pipeline-stages";

export function KnowledgeBaseStatePill({
	state,
}: {
	state: KnowledgeBaseState;
}) {
	switch (state) {
		case "building":
			return <StatusPill status="running" label="Building" />;
		case "needs_attention":
			return <StatusPill status="failed" label="Needs attention" />;
		case "not_indexed":
			return <StatusPill status="pending" label="Not indexed" />;
		case "ready":
			return <StatusPill status="done" label="Ready" showsMarker={false} />;
	}
}
