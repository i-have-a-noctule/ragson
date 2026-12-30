import {
	CpuIcon,
	HashIcon,
	type IconComponent,
	ScrollTextIcon,
} from "@/shared/ui/icons";
import type { MetricScorer } from "../model/metrics";

export const SCORER_ICONS: Record<MetricScorer, IconComponent> = {
	judge: ScrollTextIcon,
	written_by_you: ScrollTextIcon,
	ready_made: ScrollTextIcon,
	formula: HashIcon,
	small_model: CpuIcon,
};
