/** A row of the Export menu. */
export interface Row {
	format: string;
	label: string;
	/** A line that tells what the file is. */
	detail: string;
	/** The row exports the board in Play, not the whole canvas. */
	board?: boolean;
}

/** The export route in the config of the host page. */
export interface ExportConfig {
	url: string;
	formats: string[];
}

/** The file extension of each format, for the name when the server gives none. */
const EXT: Record<string, string> = {
	pdf: "pdf",
	png: "png",
	html: "html",
	md: "md",
	docx: "docx",
};

/** The rows of the Export menu for each kind, in the order of the menu. */
export const rows: Record<"page" | "canvas" | "doc", Row[]> = {
	canvas: [
		{ format: "pdf", label: "PDF", detail: "All boards, one page each" },
		{ format: "png", label: "PNG", detail: "All boards as a .zip, 2×" },
		{ format: "png", label: "PNG of this board", detail: "2×", board: true },
		{ format: "html", label: "HTML", detail: "Portable copy, .zip" },
	],
	page: [
		{ format: "pdf", label: "PDF", detail: "Whole page, paged" },
		{ format: "png", label: "PNG", detail: "Whole page" },
		{ format: "html", label: "HTML", detail: "Portable copy, one file" },
	],
	doc: [
		{ format: "pdf", label: "PDF", detail: "Paged file" },
		{ format: "docx", label: "Word", detail: ".docx" },
		{ format: "md", label: "Markdown", detail: ".md, the source" },
		{ format: "html", label: "HTML", detail: "One file" },
	],
};

/** A canvas and a doc have their own rows. Each other kind of page is a page. */
function kindOf(type: string): "page" | "canvas" | "doc" {
	return type === "canvas" || type === "doc" ? type : "page";
}

/** The rows of the kind that the route answers. "PNG of this board" shows only when a board is open. */
export function menuRows(type: string, formats: string[], board?: string): Row[] {
	return rows[kindOf(type)].filter(
		(r) => formats.includes(r.format) && (r.board !== true || board !== undefined),
	);
}

/** The file name of a Content-Disposition header: the UTF-8 form first, then the plain form. Empty when it has none. */
export function fileNameOf(disposition: string | null): string {
	if (!disposition) return "";
	const star = /filename\*\s*=\s*utf-8''([^;]+)/i.exec(disposition);
	if (star?.[1]) {
		try {
			return decodeURIComponent(star[1]);
		} catch {
			// Not UTF-8: the plain form is next.
		}
	}
	const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(disposition);
	return (plain?.[1] ?? plain?.[2] ?? "").trim();
}

/** A file name that is safe to save: no path parts, no control characters. */
export function safeName(name: string): string {
	// biome-ignore lint/suspicious/noControlCharactersInRegex: this removes them
	const clean = (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
	return /^\.*$/.test(clean) ? "download" : clean;
}

/** The message of an error reply of the host, else "the <what> answered <status>". `what` names the route, for example "export". */
export async function failure(res: Response, what: string): Promise<Error> {
	const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
	const message = body?.error?.message;
	return new Error(
		typeof message === "string" && message !== "" ? message : `the ${what} answered ${res.status}`,
	);
}

/** Runs one row: reads the file from the export route and saves it with an anchor download. The name comes from Content-Disposition. */
export async function runExport(cfg: ExportConfig, row: Row, board?: string): Promise<void> {
	const u = new URL(cfg.url, location.href);
	u.searchParams.set("format", row.format);
	if (row.board === true && board !== undefined) u.searchParams.set("board", board);
	const res = await fetch(u);
	if (!res.ok) throw await failure(res, "export");
	const blob = await res.blob();
	const name = safeName(
		fileNameOf(res.headers.get("content-disposition")) || `export.${EXT[row.format] ?? "bin"}`,
	);
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
