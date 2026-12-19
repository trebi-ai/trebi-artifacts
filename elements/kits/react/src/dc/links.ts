// The links of a Design board. board.js posts canvas.link for a link to an .html file of the
// bundle: the viewer moves Play to that board. This module adds the links that board.js does
// not take: `/` goes to the root of the canvas, `#id` scrolls in the board, and a link to
// another site opens a new tab, or asks the host when the sandbox refuses the popup.
import { post } from "./logic";

/** Installs the links on a window. Returns a function that stops it. */
export function installLinks(win: Window): () => void {
	const onClick = (e: MouseEvent) => {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return;
		const a = (e.target as Element | null)?.closest?.("a[href]");
		if (!a || a.hasAttribute("download")) return;
		const target = a.getAttribute("target");
		if (target && target !== "_self") return;
		const raw = a.getAttribute("href") ?? "";
		if (raw.startsWith("#")) {
			e.preventDefault();
			const id = raw.slice(1);
			if (id) win.document.getElementById(id)?.scrollIntoView({ block: "start" });
			return;
		}
		let url: URL;
		try {
			url = new URL(raw, win.document.baseURI);
		} catch {
			return;
		}
		if (url.origin === new URL(win.location.href).origin) {
			// The root of the canvas. The other files of the bundle stay with board.js.
			if (raw === "/" || raw.startsWith("/?")) {
				e.preventDefault();
				post("canvas.link", { href: "/" });
			}
			return;
		}
		if (url.protocol !== "https:" && url.protocol !== "http:") return;
		e.preventDefault();
		if (!win.open(url.href, "_blank", "noopener")) post("canvas.link", { href: url.href });
	};
	win.document.addEventListener("click", onClick, true);
	return () => win.document.removeEventListener("click", onClick, true);
}
