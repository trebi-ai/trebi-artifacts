// The print view of a canvas. With ?print=1 the page lays out each board of the canvas in
// its own block at its size, with a named page for each block. The renderer prints the view
// when <html> has data-print-ready. The module is a lazy chunk: only a print view loads it.
import { type BoardSpec, boardOrder, type CanvasDoc } from "./camera";

const MAX_WAIT_MS = 15_000;

/** Shows the print view of the canvas at base in root. */
export async function printCanvas(root: HTMLElement, base: URL): Promise<void> {
	const html = document.documentElement;
	html.setAttribute("data-print-wait", "");
	let doc: CanvasDoc | null = null;
	try {
		const res = await fetch(new URL("canvas.json", base));
		if (res.ok) doc = (await res.json()) as CanvasDoc;
	} catch {
		// The ready attribute below says that nothing more comes.
	}
	if (!doc) {
		html.setAttribute("data-print-ready", "");
		return;
	}
	const order = boardOrder(doc);
	const style = document.createElement("style");
	style.textContent = printStyle(doc, order);
	const frag = document.createDocumentFragment();
	frag.append(style);
	const frames: HTMLIFrameElement[] = [];
	for (const [i, path] of order.entries()) {
		const spec = doc.boards[path] as BoardSpec;
		const page = document.createElement("div");
		page.className = `pg p${i}`;
		const frame = document.createElement("iframe");
		frame.setAttribute("sandbox", "allow-scripts");
		frame.setAttribute("referrerpolicy", "no-referrer");
		frame.title = spec.title || path;
		frame.width = String(spec.w);
		frame.height = String(spec.h);
		frame.src = boardURL(base, path);
		page.append(frame);
		frag.append(page);
		frames.push(frame);
	}
	root.replaceChildren(frag);
	// Each board page sends page.ready to its parent at load. The view is ready when each
	// board sent it, or after 15 s.
	const waiting = new Set(frames);
	let done = false;
	const finish = () => {
		if (done) return;
		done = true;
		window.removeEventListener("message", onMessage);
		html.setAttribute("data-print-ready", "");
	};
	const onMessage = (e: MessageEvent) => {
		const m = e.data as { v?: unknown; type?: unknown; name?: unknown } | null;
		if (m?.v !== "trebi-artifact/1" || m.type !== "event" || m.name !== "page.ready") return;
		for (const f of waiting) {
			if (e.source === f.contentWindow) {
				waiting.delete(f);
				break;
			}
		}
		if (waiting.size === 0) finish();
	};
	window.addEventListener("message", onMessage);
	setTimeout(finish, MAX_WAIT_MS);
	if (frames.length === 0) finish();
}

/** The page rules: one named page for each board, at its size. */
function printStyle(doc: CanvasDoc, order: string[]): string {
	const rules: string[] = [];
	for (const [i, p] of order.entries()) {
		const b = doc.boards[p] as BoardSpec;
		rules.push(`@page b${i} { size: ${b.w}px ${b.h}px; margin: 0 }`);
		rules.push(`.p${i} { page: b${i}; width: ${b.w}px; height: ${b.h}px; overflow: hidden }`);
	}
	return `html,body{margin:0;background:#fff}.pg{break-after:page}.pg:last-child{break-after:auto}.pg iframe{border:0;display:block;background:#fff}${rules.join("")}`;
}

function boardURL(base: URL, path: string): string {
	return new URL(path.split("/").map(encodeURIComponent).join("/"), base).href;
}
