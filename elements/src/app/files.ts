// The value of an image or a file field: a thumbnail with a preview, or a link.
import type { RecordFieldInfo } from "../runtime/protocol";
import { fileSrc } from "./format";

export const fileName = (path: string): string => path.split("/").pop() ?? path;

/** Shows the large picture in a sheet of the app kit, or else in a new tab. */
function preview(path: string, label: string): void {
	const url = `${fileSrc(path)}?thumb=1024`;
	if (!customElements.get("t-sheet")) {
		window.open(url, "_blank", "noopener");
		return;
	}
	const sheet = document.createElement("t-sheet") as HTMLElement & { show(): void };
	sheet.setAttribute("heading", label);
	const img = document.createElement("img");
	img.src = url;
	img.alt = label;
	img.style.cssText = "display: block; max-width: 100%; max-height: 70dvh; margin: auto;";
	sheet.append(img);
	sheet.addEventListener("close", () => sheet.remove());
	document.body.append(sheet);
	sheet.show();
}

/** The 256 pixel picture. A tap on `tap` opens the large one. A failed picture gives `or`. */
export function thumbnail(
	path: string,
	label: string,
	or: Node | string = fileName(path),
	tap?: HTMLElement,
): HTMLImageElement {
	const img = document.createElement("img");
	img.src = `${fileSrc(path)}?thumb=256`;
	img.alt = label;
	img.loading = "lazy";
	img.addEventListener("error", () => img.replaceWith(or));
	// The row or the card around the picture does not open too.
	(tap ?? img).addEventListener("click", (e) => {
		e.preventDefault();
		e.stopPropagation();
		preview(path, label);
	});
	return img;
}

export function fileLink(path: string, name = fileName(path)): HTMLAnchorElement {
	const a = document.createElement("a");
	a.href = fileSrc(path);
	a.target = "_blank";
	a.rel = "noopener";
	a.textContent = name;
	a.addEventListener("click", (e) => e.stopPropagation());
	return a;
}

/** The node of the value of a field. Null: the value is not a file. */
export function fileValue(f: RecordFieldInfo, value: unknown, label: string): HTMLElement | null {
	if (typeof value !== "string" || !value) return null;
	if (f.type === "image") return thumbnail(value, label);
	return f.type === "file" ? fileLink(value) : null;
}

/** A picture that the keyboard can open too. */
export function imageButton(path: string, label: string): HTMLButtonElement {
	const button = document.createElement("button");
	button.type = "button";
	button.className = "thumb";
	button.setAttribute("aria-label", `Open ${label}`);
	button.append(thumbnail(path, label, fileName(path), button));
	return button;
}
