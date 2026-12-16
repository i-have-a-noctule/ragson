import {
	agentDrawing,
	alertDrawing,
	arrowRightDrawing,
	checkDrawing,
	clockDrawing,
	coinsDrawing,
	databaseDrawing,
	documentDrawing,
	flaskDrawing,
	gaugeDrawing,
	hashDrawing,
	layersDrawing,
	playDrawing,
	plugDrawing,
	plusDrawing,
	refreshDrawing,
	serverDrawing,
	slidersDrawing,
	sparklesDrawing,
	trashDrawing,
} from "./icon-drawings";
import { createRagsonIcon } from "./ragson-icon";

// The one place the app takes icons from: every screen imports `@/shared/ui/icons`, never `lucide-react`
// (Biome enforces it). Change an icon here and every screen follows. ICONS.md at the repo root holds the rules.

export type {
	LucideIcon as IconComponent,
	LucideProps as IconProps,
} from "lucide-react";

// Ragson icons: one per drawing in icon-drawings.ts.

export const AgentIcon = createRagsonIcon(agentDrawing);
export const AlertIcon = createRagsonIcon(alertDrawing);
export const ArrowRightIcon = createRagsonIcon(arrowRightDrawing);
export const CheckIcon = createRagsonIcon(checkDrawing);
export const ClockIcon = createRagsonIcon(clockDrawing);
export const CoinsIcon = createRagsonIcon(coinsDrawing);
export const DatabaseIcon = createRagsonIcon(databaseDrawing);
export const DocumentIcon = createRagsonIcon(documentDrawing);
export const FlaskIcon = createRagsonIcon(flaskDrawing);
export const GaugeIcon = createRagsonIcon(gaugeDrawing);
export const HashIcon = createRagsonIcon(hashDrawing);
export const LayersIcon = createRagsonIcon(layersDrawing);
export const PlayIcon = createRagsonIcon(playDrawing);
export const PlugIcon = createRagsonIcon(plugDrawing);
export const PlusIcon = createRagsonIcon(plusDrawing);
export const RefreshIcon = createRagsonIcon(refreshDrawing);
export const ServerIcon = createRagsonIcon(serverDrawing);
export const SlidersIcon = createRagsonIcon(slidersDrawing);
export const SparklesIcon = createRagsonIcon(sparklesDrawing);
export const TrashIcon = createRagsonIcon(trashDrawing);

// Not drawn yet (ICONS.md section 6). When a drawing ships, replace its line here with
// `export const <Name>Icon = createRagsonIcon(<name>Drawing);` and no screen needs to change.
export {
	Activity as ActivityIcon,
	AlignLeft as AlignLeftIcon,
	ArrowDown as ArrowDownIcon,
	ArrowLeft as ArrowLeftIcon,
	ArrowLeftRight as ArrowLeftRightIcon,
	ArrowUp as ArrowUpIcon,
	ArrowUpDown as ArrowUpDownIcon,
	Binary as BinaryIcon,
	BookOpen as BookOpenIcon,
	Box as BoxIcon,
	Boxes as BoxesIcon,
	BrainCircuit as BrainCircuitIcon,
	Cable as CableIcon,
	Calendar as CalendarIcon,
	CheckCheck as CheckCheckIcon,
	ChevronDown as ChevronDownIcon,
	ChevronRight as ChevronRightIcon,
	ChevronUp as ChevronUpIcon,
	CircleCheck as CircleCheckIcon,
	CircleHelp as CircleHelpIcon,
	Columns2 as Columns2Icon,
	Command as CommandIcon,
	Copy as CopyIcon,
	CornerDownLeft as CornerDownLeftIcon,
	Cpu as CpuIcon,
	Download as DownloadIcon,
	EllipsisVertical as EllipsisVerticalIcon,
	Equal as EqualIcon,
	Eraser as EraserIcon,
	ExternalLink as ExternalLinkIcon,
	Eye as EyeIcon,
	EyeOff as EyeOffIcon,
	File as FileIcon,
	FileUp as FileUpIcon,
	Filter as FilterIcon,
	Flag as FlagIcon,
	Folder as FolderIcon,
	FolderOpen as FolderOpenIcon,
	FolderTree as FolderTreeIcon,
	GitBranch as GitBranchIcon,
	GitCompare as GitCompareIcon,
	GitCompareArrows as GitCompareArrowsIcon,
	Globe as GlobeIcon,
	Grid3x3 as Grid3x3Icon,
	Hammer as HammerIcon,
	HardDrive as HardDriveIcon,
	Heading as HeadingIcon,
	History as HistoryIcon,
	Image as ImageIcon,
	Info as InfoIcon,
	KeyRound as KeyRoundIcon,
	Languages as LanguagesIcon,
	LayoutDashboard as LayoutDashboardIcon,
	LayoutGrid as LayoutGridIcon,
	Link as LinkIcon,
	List as ListIcon,
	ListChecks as ListChecksIcon,
	ListFilter as ListFilterIcon,
	ListOrdered as ListOrderedIcon,
	ListPlus as ListPlusIcon,
	ListTree as ListTreeIcon,
	Lock as LockIcon,
	LogIn as LogInIcon,
	LogOut as LogOutIcon,
	Merge as MergeIcon,
	MessageSquare as MessageSquareIcon,
	MessageSquareText as MessageSquareTextIcon,
	Minus as MinusIcon,
	Network as NetworkIcon,
	Package as PackageIcon,
	PanelLeft as PanelLeftIcon,
	PanelLeftClose as PanelLeftCloseIcon,
	PanelLeftOpen as PanelLeftOpenIcon,
	PanelRightOpen as PanelRightOpenIcon,
	Pause as PauseIcon,
	Pencil as PencilIcon,
	PenLine as PenLineIcon,
	PlugZap as PlugZapIcon,
	Power as PowerIcon,
	Replace as ReplaceIcon,
	Rocket as RocketIcon,
	RotateCcw as RotateCcwIcon,
	Route as RouteIcon,
	Ruler as RulerIcon,
	Scale as ScaleIcon,
	ScatterChart as ScatterChartIcon,
	ScrollText as ScrollTextIcon,
	Search as SearchIcon,
	Settings2 as Settings2Icon,
	Share2 as Share2Icon,
	ShieldCheck as ShieldCheckIcon,
	Split as SplitIcon,
	Table2 as Table2Icon,
	Tag as TagIcon,
	Tags as TagsIcon,
	Terminal as TerminalIcon,
	TextCursorInput as TextCursorInputIcon,
	TextQuote as TextQuoteIcon,
	TextSearch as TextSearchIcon,
	Thermometer as ThermometerIcon,
	Timer as TimerIcon,
	ToggleLeft as ToggleLeftIcon,
	TrendingUp as TrendingUpIcon,
	Trophy as TrophyIcon,
	Upload as UploadIcon,
	UserPlus as UserPlusIcon,
	UserRound as UserRoundIcon,
	Users as UsersIcon,
	Wrench as WrenchIcon,
	X as XIcon,
	Zap as ZapIcon,
} from "lucide-react";
