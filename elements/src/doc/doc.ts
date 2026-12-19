import "../index";
import type { TMarkdown } from "../elements/t-markdown";
import type { Trebi } from "../runtime/trebi";

/**
 * The viewer of a doc. It shows the Markdown of the page in a t-markdown. When the host asks
 * for a snapshot, it answers with an image of each block that can draw one.
 */
export class DocViewer {
	#off: (() => void) | null = null;

	constructor(
		private readonly doc: TMarkdown,
		private readonly trebi: Trebi,
	) {}

	start(): void {
		this.#off = this.trebi.on("snapshot", (e) => void this.answer(e.request, e.blocks));
	}

	stop(): void {
		this.#off?.();
		this.#off = null;
	}

	async answer(request: string, blocks?: string[]): Promise<void> {
		const images = await this.doc.snapshot(blocks);
		this.trebi.emit("snapshot.result", { request, images });
	}
}

// The page doc.html has this attribute on <html>. A test that imports the class does not.
// With ?print=1 the page shows the light theme and sets data-print-ready when the doc drew.
if (typeof document !== "undefined" && document.documentElement.hasAttribute("data-trebi-doc")) {
	const doc = document.querySelector<TMarkdown>("t-markdown");
	const trebi = window.trebi;
	const print = new URL(document.baseURI).searchParams.get("print") === "1";
	if (print) {
		document.documentElement.dataset.theme = "light";
		document.documentElement.style.colorScheme = "light";
		document.documentElement.setAttribute("data-print-wait", "");
	}
	const ready = () => {
		if (print) document.documentElement.setAttribute("data-print-ready", "");
		trebi?.ready();
	};
	if (doc && trebi) {
		new DocViewer(doc, trebi).start();
		void doc.settled().then(ready);
	} else {
		if (print) document.documentElement.setAttribute("data-print-ready", "");
		trebi?.ready();
	}
}
