// The snapshot of the DOM of a page, or of a board, for the crop of a comment: a copy of the
// document as it is on the screen, not as its file is. The picker loads this chunk only on
// comment.snapshot. The daemon renders the HTML with no script, so the copy holds the state
// in its attributes: the values of the fields, and each canvas as an image.
import { MAX_SNAPSHOT_BYTES } from "../runtime/protocol";

/**
 * Copies the state of a live tree into its clone: the values of the fields, the canvases as
 * images, and the open shadow roots. The two trees have the same elements in the same order.
 * Gives the shadow roots of the clone.
 */
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const fieldsOf = (n: ParentNode) => [...n.querySelectorAll("input, textarea, select")] as Field[];

function mirror(live: ParentNode, copy: ParentNode, doc: Document): ShadowRoot[] {
	const all = [...copy.querySelectorAll("*")] as Element[];
	const fields = fieldsOf(copy);
	fieldsOf(live).forEach((el, i) => {
		const to = fields[i];
		if (!to) return;
		if (el instanceof HTMLTextAreaElement) to.textContent = el.value;
		else if (el instanceof HTMLSelectElement)
			[...(to as HTMLSelectElement).children].forEach((o, j) => {
				o.toggleAttribute("selected", el.options[j]?.selected ?? false);
			});
		else {
			if (el.type === "checkbox" || el.type === "radio") to.toggleAttribute("checked", el.checked);
			else to.setAttribute("value", el.value);
		}
	});
	live.querySelectorAll("canvas").forEach((el, i) => {
		const to = all.filter((e) => e.localName === "canvas")[i];
		if (!to) return;
		const img = doc.createElement("img");
		for (const a of el.attributes) img.setAttribute(a.name, a.value);
		img.setAttribute("width", String(el.width));
		img.setAttribute("height", String(el.height));
		try {
			img.src = el.toDataURL();
		} catch {
			// A canvas with pixels of another origin is tainted: the copy keeps an empty box.
		}
		to.replaceWith(img);
	});
	const roots: ShadowRoot[] = [];
	[...live.querySelectorAll("*")].forEach((el, i) => {
		const src = el.shadowRoot;
		if (!src || !all[i]) return;
		const root = all[i].attachShadow({ mode: "open" });
		root.append(...[...src.childNodes].map((n) => n.cloneNode(true)));
		roots.push(root, ...mirror(src, root, doc));
	});
	return roots;
}

/** The HTML of the document as it is on the screen: the values of its fields, its canvases as images, and its open shadow roots. Scripts, the attributes of their events, and the picker of comment mode are out. Over `limit` bytes of UTF-8, the answer is skipped. */
export function domSnapshot(
	doc: Document,
	limit = MAX_SNAPSHOT_BYTES,
): { html: string } | { skipped: "too_large" } {
	const copy = doc.documentElement.cloneNode(true) as HTMLElement;
	const roots = mirror(doc.documentElement, copy, doc);
	for (const el of copy.querySelectorAll("[data-comment-ui], script")) el.remove();
	for (const el of copy.querySelectorAll("*"))
		for (const a of [...el.attributes]) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
	// getHTML gives the shadow roots, but it starts at the children of the html element: the
	// start tag of the element goes back.
	const inner =
		roots.length && copy.getHTML
			? copy.getHTML({ shadowRoots: roots }).replace(/^<!doctype[^>]*>\s*/i, "")
			: copy.innerHTML;
	const shell = copy.cloneNode(false) as HTMLElement;
	const html = `<!doctype html>\n${shell.outerHTML.replace("</html>", inner)}</html>`;
	return new TextEncoder().encode(html).length > limit ? { skipped: "too_large" } : { html };
}
