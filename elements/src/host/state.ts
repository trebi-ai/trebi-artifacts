import liveSvg from "../../../contract/host-icons/live.svg?raw";
import savedSvg from "../../../contract/host-icons/saved.svg?raw";
import waitingSvg from "../../../contract/host-icons/waiting.svg?raw";

/** The state of the artifact that the host page shows: a saved version, a live draft, or a draft that waits for its first edit. */
export type HostState = "saved" | "live" | "waiting";

/** What the header and the tab show: the state, the title, the version, and the picture of the tab when the artifact has one. `timeline` says that the page has a version picker: the chip stays hidden and the title tells the progress. */
export interface StateView {
	state: HostState;
	title: string;
	n: number;
	of: number;
	icon?: string;
	timeline?: boolean;
}

const MARKS: Record<HostState, string> = { saved: savedSvg, live: liveSvg, waiting: waitingSvg };

/** The MIME type of a data URL, or "". */
function mimeOf(data: string): string {
	return /^data:([^;,]+)/.exec(data)?.[1] ?? "";
}

/** The data URL of the mark of a state: a dark tile with a ring. An unknown state gives the saved mark. */
export function markFor(state: string): string {
	const svg = MARKS[state as HostState] ?? savedSvg;
	return `data:image/svg+xml,${encodeURIComponent(svg.trim())}`;
}

/** The icon of the tab: the picture of the artifact when it has one, else the mark of the state. */
export function iconFor(s: Pick<StateView, "state" | "icon">): { href: string; type: string } {
	if (s.icon?.startsWith("data:image/")) return { href: s.icon, type: mimeOf(s.icon) };
	return { href: markFor(s.state), type: "image/svg+xml" };
}

/** The title of the tab. A draft starts with its state in words; a saved version has no prefix. */
export function titleFor(state: HostState, title: string): string {
	switch (state) {
		case "live":
			return `Live · ${title}`;
		case "waiting":
			return `Waiting · ${title}`;
		default:
			return title;
	}
}

/** The text of the version chip. Empty when the version is not known. */
export function chipFor(state: HostState, n: number, of: number): string {
	if (state !== "saved") return "Live draft";
	if (n <= 0) return "";
	if (of <= 0) return `v${n}`;
	if (n >= of) return `v${n} · latest`;
	return `v${n} of ${of}`;
}

/** The title of the tab of a page with a version picker: the state is in words only while the newest state is in progress. */
export function timelineTitle(progress: boolean, title: string): string {
	return progress ? `In progress · ${title}` : title;
}

/** Sets the title of the tab, the version chip, and the icon of the tab. With a timeline, the chip stays hidden and the title tells the progress. */
export function applyState(doc: Document, s: StateView): void {
	doc.title = s.timeline ? timelineTitle(s.state === "live", s.title) : titleFor(s.state, s.title);
	const chip = doc.getElementById("chip");
	if (chip) {
		const text = s.timeline ? "" : chipFor(s.state, s.n, s.of);
		chip.textContent = text;
		chip.hidden = text === "";
		chip.classList.toggle("live", !s.timeline && s.state !== "saved");
	}
	const icon = doc.getElementById("icon");
	if (icon) {
		const { href, type } = iconFor(s);
		icon.setAttribute("href", href);
		icon.setAttribute("type", type);
	}
}
