import {
	CpuIcon,
	HashIcon,
	type IconComponent,
	PackageIcon,
	PencilIcon,
	ScaleIcon,
} from "@/shared/ui/icons";
import type { MetricScorer } from "../model/metrics";

export const SCORER_ICONS: Record<MetricScorer, IconComponent> = {
	judge: ScaleIcon,
	written_by_you: PencilIcon,
	ready_made: PackageIcon,
	formula: HashIcon,
	small_model: CpuIcon,
};
