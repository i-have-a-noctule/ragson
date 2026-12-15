import {
	ArrowRightIcon,
	DocumentIcon,
	FileIcon,
	GlobeIcon,
	type IconComponent,
	ImageIcon,
	InfoIcon,
	ScrollTextIcon,
	Table2Icon,
} from "@/shared/ui/icons";
import type { FileKind, FileReader } from "../model/file-readers";
import { ParserMark } from "./DocumentParserField";

const KIND_ICONS: Record<FileKind, IconComponent> = {
	text: DocumentIcon,
	html: GlobeIcon,
	pdf: FileIcon,
	office: ScrollTextIcon,
	image: ImageIcon,
	table: Table2Icon,
};

/** Each kind of file of the knowledge base, and the parser or the library that reads it. */
export function FileReaders({ readers }: { readers: readonly FileReader[] }) {
	if (readers.length === 0) return null;
	return (
		<section className="file-readers" aria-labelledby="file-readers-title">
			<h3 className="file-readers-title" id="file-readers-title">
				Who reads your files
			</h3>
			<ul className="file-readers-list" aria-live="polite">
				{readers.map((reader) => {
					const KindIcon = KIND_ICONS[reader.kind];
					return (
						<li key={reader.kind}>
							<span className="file-readers-files">
								<KindIcon size={16} aria-hidden="true" />
								{reader.files}
							</span>
							<span className="file-readers-reader">
								<ArrowRightIcon size={14} aria-hidden="true" />
								{reader.parser && <ParserMark parser={reader.parser} />}
								{reader.isSkipped && <InfoIcon size={14} aria-hidden="true" />}
								{reader.reader}
							</span>
							<span className="file-readers-detail">{reader.detail}</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
