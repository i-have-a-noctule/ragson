import { StatusPill } from "@/shared/ui/StatusPill";
import {
	TESTSET_STATUS_TITLES,
	type TestsetStatus,
} from "../model/testset-readiness";

/** A testset waiting for a step reads as pending in grey; only a broken link is a failure. */
export function TestsetStatusPill({ status }: { status: TestsetStatus }) {
	if (status === "ready")
		return (
			<StatusPill
				status="done"
				label={TESTSET_STATUS_TITLES.ready}
				showsMarker={false}
			/>
		);
	if (status === "not_ready")
		return (
			<StatusPill status="pending" label={TESTSET_STATUS_TITLES.not_ready} />
		);
	return <StatusPill status="failed" label={TESTSET_STATUS_TITLES.attention} />;
}
