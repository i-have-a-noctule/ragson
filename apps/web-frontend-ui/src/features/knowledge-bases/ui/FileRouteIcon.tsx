import {
	CircleAlert,
	FileText,
	Image,
	type LucideIcon,
	Table2,
} from "lucide-react";
import type { FileRouteGroupName } from "../model/file-routes";

const ROUTE_ICONS: Record<FileRouteGroupName, LucideIcon> = {
	documents: FileText,
	tables: Table2,
	images: Image,
	unsupported: CircleAlert,
};

export function FileRouteIcon({
	route,
	className,
}: {
	route: FileRouteGroupName;
	className?: string;
}) {
	const Icon = ROUTE_ICONS[route];
	return <Icon className={className} aria-hidden="true" />;
}
