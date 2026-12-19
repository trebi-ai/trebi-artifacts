import "../index";
import type { TMarkdown } from "../elements/t-markdown";
import type { Change } from "../runtime/protocol";
import type { Trebi } from "../runtime/trebi";

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i;

/**
 * The viewer of a doc. It shows the Markdown of the page in a t-markdown. When the host asks
 * for a snapshot, it answers with an image of each block that can draw one.
 *
 * After the first draw it says that the page can patch. On `files.changed` the Markdown draws
 * again only the blocks that changed, and a changed image refreshes in place. On `live.jump`
 * it shows the block of a change. A patch that fails asks the host for a new frame.
 */
export class DocViewer {
	#offs: (() => void)[] = [];
	/** The paths that hold the text of the doc: the one that the page reads, and the entry of the manifest. */
	#entries = new Set<string>();
	#version = 0;
	#busy = false;
	#queued: string[] = [];

	constructor(
		private readonly doc: TMarkdown,
		private readonly trebi: Trebi,
	) {
		this.#entries.add(doc.getAttribute("src") ?? "doc.md");
	}

	start(): void {
		this.#offs.push(
			this.trebi.on("snapshot", (e) => void this.answer(e.request, e.blocks)),
			this.trebi.on("files.changed", (e) =>
				this.changed(Array.isArray(e.paths) ? [...e.paths] : []),
			),
			this.trebi.on("live.jump", (e) => {
				if (e.target) void this.doc.showChange(e.target);
			}),
		);
		void this.readEntry();
		// The page can patch from its first draw. A change before it loads a new frame.
		void this.doc.settled().then(() => this.trebi.emit("page.live", { patch: true }));
	}

	stop(): void {
		for (const off of this.#offs.splice(0)) off();
	}

	async answer(request: string, blocks?: string[]): Promise<void> {
		const images = await this.doc.snapshot(blocks);
		this.trebi.emit("snapshot.result", { request, images });
	}

	/** A change of the files. A change that comes during a patch waits for it, in one patch. */
	changed(paths: string[]): void {
		if (paths.length === 0) return;
		if (this.#busy) {
			this.#queued.push(...paths);
			return;
		}
		this.#busy = true;
		void this.patch(paths).finally(() => {
			this.#busy = false;
			if (this.#queued.length === 0) return;
			const next = [...new Set(this.#queued)];
			this.#queued = [];
			this.changed(next);
		});
	}

	/** Patches the text and the images that changed, and tells the host what changed. */
	async patch(paths: string[]): Promise<void> {
		const changes: Change[] = [];
		if (paths.some((p) => this.#entries.has(p))) {
			try {
				const made = await this.doc.patch();
				if (made) changes.push(...made);
			} catch (err) {
				console.warn(`doc: the patch failed: ${err instanceof Error ? err.message : String(err)}`);
				this.trebi.emit("page.remount", {});
				return;
			}
		}
		const images = paths.filter((p) => IMAGE.test(p));
		if (images.length > 0) changes.push(...(await this.doc.refreshImages(images, ++this.#version)));
		if (changes.length > 0) this.trebi.emit("page.patched", { changes });
	}

	/** The entry of the manifest, when the text of the doc has another path than doc.md. */
	async readEntry(): Promise<void> {
		try {
			const res = await fetch(new URL("trebi.json", this.doc.ownerDocument.baseURI), {
				cache: "no-store",
			});
			if (!res.ok) return;
			const entry = ((await res.json()) as { entry?: unknown }).entry;
			if (typeof entry === "string" && entry !== "") this.#entries.add(entry);
		} catch {
			// No manifest here: the text is at the path that the page reads.
		}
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
		const viewer = new DocViewer(doc, trebi);
		// page.ready comes first, then page.live: the host knows that the page can patch.
		void doc.settled().then(ready);
		viewer.start();
	} else {
		if (print) document.documentElement.setAttribute("data-print-ready", "");
		trebi?.ready();
	}
}
