// The parts of a Design canvas that a plain canvas does not need: the notes that the base
// viewer does not draw, and the page switcher. The viewer loads this chunk only when a canvas
// has one of them, so a plain canvas pays nothing.
import { type CanvasDoc, type NoteSpec, noteRect } from "./camera";
import { place } from "./place";

/** The style of the Design notes and of the page switcher. It goes into the shadow root once. */
export const DESIGN_STYLE = `
.nt.sk { padding: 12px 16px; border-radius: 4px; background: var(--t-accent); color: var(--t-foreground); }
.nt.se { padding: 8px 12px; border: 2px dashed var(--t-border-strong); border-radius: 6px; }
.nt.sh { box-sizing: border-box; border: 2px solid var(--t-border-strong); }
.nt.sh.ov { border-radius: 50%; }
.nt.im { display: block; object-fit: contain; }
.nt.lk { display: flex; flex-direction: column; gap: 4px; padding: 10px 14px; box-sizing: border-box; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: 6px; color: var(--t-foreground); pointer-events: auto; cursor: pointer; }
.nt.lk:hover { border-color: var(--t-primary); }
.nt.lk:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 2px; }
.nt.lk small { color: var(--t-muted-foreground); font-size: 0.55em; }
.zc select { font: inherit; color: var(--t-foreground); background: var(--t-panel); border: 0; border-radius: 4px; padding: 2px 4px; max-width: 12em; cursor: pointer; }
.zc select:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
`;

/** The class of each Design note kind. */
const CLASS: Record<string, string> = {
	none: "sk",
	section: "se",
	rect: "sh",
	oval: "sh ov",
	image: "im",
	link: "lk",
};

/** What a Design note needs from the viewer. */
export interface NoteHost {
	/** The URL of a file of the bundle. */
	file(path: string): URL;
	/** Opens a link to another site in a new tab, or asks the host. */
	open(href: string): void;
}

/** The host of a link, for a link card. */
function hostOf(href: string): string {
	try {
		return new URL(href).host;
	} catch {
		return href;
	}
}

/** A color of a note when it is a CSS hex or a name, else undefined. */
function cssColor(value: string | undefined): string | undefined {
	return value && /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]+)$/i.test(value)
		? value
		: undefined;
}

/**
 * Makes the node of a Design note: a sticky note, a section, a shape, a picture or a link card.
 * It returns null for a note with no file or no text.
 */
export function designNote(doc: Document, n: NoteSpec, host: NoteHost): HTMLElement | null {
	const kind = n.kind ?? "note";
	const shape = kind === "rect" || kind === "oval";
	const image = kind === "image";
	const link = kind === "link";
	if (image && !n.src) return null;
	if (!image && !shape && !link && typeof n.text !== "string") return null;
	const note: HTMLElement = image ? doc.createElement("img") : doc.createElement("div");
	note.className = `nt ${CLASS[kind] ?? ""}`;
	place(note, n.x, n.y);
	const r = noteRect(n);
	if (shape || image || link || kind === "none" || kind === "section") {
		note.style.width = `${r.w}px`;
		note.style.height = `${r.h}px`;
	}
	if (n.maxW && n.maxW > 0) note.style.maxWidth = `${n.maxW}px`;
	if (n.maxH && n.maxH > 0) note.style.maxHeight = `${n.maxH}px`;
	if (n.size && n.size > 0) note.style.fontSize = `${n.size}px`;
	if (n.bold) note.style.fontWeight = "600";
	if (n.italic) note.style.fontStyle = "italic";
	const color = cssColor(n.color);
	if (color) note.style.color = color;
	const fill = cssColor(n.fill);
	if (fill) note.style.background = fill;
	if (shape && color) note.style.borderColor = color;
	if (image) {
		const img = note as HTMLImageElement;
		img.src = host.file(n.src ?? "").href;
		img.alt = n.text ?? "";
		img.loading = "lazy";
	} else if (link) {
		const text = doc.createElement("span");
		text.textContent = n.text ?? "";
		const site = doc.createElement("small");
		site.textContent = hostOf(n.href ?? "");
		note.append(text, site);
		note.setAttribute("role", "link");
		note.tabIndex = 0;
		const open = () => host.open(n.href ?? "");
		note.addEventListener("click", open);
		note.addEventListener("keydown", (e) => {
			if (e.key !== "Enter" && e.key !== " ") return;
			e.preventDefault();
			open();
		});
	} else if (!shape) {
		note.textContent = n.text ?? "";
	}
	return note;
}

/**
 * Shows the page switcher in the zoom bar when the canvas has more than one page. A canvas with
 * one page or with no page has no switcher. The callback shows the page that the user picks.
 */
export function renderPages(
	root: ShadowRoot,
	doc: Document,
	canvas: CanvasDoc,
	page: string,
	show: (id: string) => void,
): void {
	const bar = root.querySelector(".zc");
	if (!bar) return;
	const pages = canvas.pages ?? [];
	let select = bar.querySelector("select") as HTMLSelectElement | null;
	if (pages.length < 2) {
		select?.remove();
		return;
	}
	if (!select) {
		select = doc.createElement("select");
		select.setAttribute("aria-label", "Page");
		select.addEventListener("change", () => show((select as HTMLSelectElement).value));
		bar.prepend(select);
	}
	select.replaceChildren(
		...pages.map((p) => {
			const option = doc.createElement("option");
			option.value = p.id;
			option.textContent = p.name || p.id;
			return option;
		}),
	);
	select.value = page;
}
