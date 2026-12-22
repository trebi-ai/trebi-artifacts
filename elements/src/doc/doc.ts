import "../index";
import type { TMarkdown } from "../elements/t-markdown";
import { quoteAnchor } from "../markdown/anchor";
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
 *
 * In comment mode, a click on a block picks the block for a comment, and a selection of text
 * shows a Comment button that picks the quote. The page takes no click of a link then. A plain
 * `c` key, and Escape in comment mode, reach the host as comment.key.
 */
export class DocViewer {
	#offs: (() => void)[] = [];
	/** The paths that hold the text of the doc: the one that the page reads, and the entry of the manifest. */
	#entries = new Set<string>();
	#version = 0;
	#busy = false;
	#queued: string[] = [];
	#comment = false;
	/** The Comment button of a selection of text, the range of the selection, and its text. */
	#pick: HTMLButtonElement | null = null;
	#range: Range | null = null;
	#text = "";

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
			this.trebi.on("comment.mode", (e) => this.#commentMode(e?.on === true)),
		);
		void this.readEntry();
		// The page can patch from its first draw. A change before it loads a new frame.
		void this.doc.settled().then(() => this.trebi.emit("page.live", { patch: true }));
		// A plain c key can start comment mode: the keys go to the host from the start.
		this.doc.ownerDocument.addEventListener("keydown", this.#onKey);
		this.#offs.push(() => this.doc.ownerDocument.removeEventListener("keydown", this.#onKey));
	}

	stop(): void {
		this.#commentMode(false);
		for (const off of this.#offs.splice(0)) off();
	}

	/** Comment mode on or off. On, a click on a block picks the block, and a selection of text shows Comment. */
	#commentMode(on: boolean): void {
		if (on === this.#comment) return;
		this.#comment = on;
		const doc = this.doc.ownerDocument;
		this.doc.removeEventListener("click", this.#onClick, true);
		doc.removeEventListener("selectionchange", this.#onSelection);
		this.#hidePick();
		if (!on) return;
		this.doc.addEventListener("click", this.#onClick, true);
		doc.addEventListener("selectionchange", this.#onSelection);
	}

	#hidePick(): void {
		this.#pick?.remove();
		this.#range = null;
		this.#text = "";
	}

	readonly #onClick = (e: MouseEvent): void => {
		if (!this.#comment) return;
		const path = e.composedPath();
		// A click on a comment mark keeps its meaning: it tells the host which comment it is.
		if (path.some((n) => n instanceof Element && n.hasAttribute("data-comment"))) return;
		e.stopPropagation();
		e.preventDefault();
		this.#hidePick();
		const block = path.find((n) => n instanceof Element && n.hasAttribute("data-block"));
		if (block instanceof Element)
			this.trebi.emit("comment.pick", {
				anchor: { block: block.getAttribute("data-block") ?? "" },
			});
	};

	/** Shows Comment at the end of a selection of the text, else hides it. */
	readonly #onSelection = (): void => {
		const sel = this.doc.ownerDocument.getSelection();
		const text = sel?.toString() ?? "";
		// The text of the selection, not isCollapsed: a selection in a shadow root can be stale there.
		const r = sel?.rangeCount && text.trim() ? sel.getRangeAt(0) : null;
		const content = this.doc.shadowRoot?.querySelector<HTMLElement>('[part="content"]');
		// WebKit points the range of a selection in a shadow root at the host or above it.
		const anc = r?.commonAncestorContainer;
		const inDoc = !!anc && (content?.contains(anc) || anc.contains(this.doc));
		if (!this.#comment || !r || !content || !inDoc) {
			this.#hidePick();
			return;
		}
		this.#range = r.cloneRange();
		this.#text = text;
		if (!this.#pick) {
			const b = this.doc.ownerDocument.createElement("button");
			b.type = "button";
			b.textContent = "Comment";
			b.style.cssText =
				"position: fixed; z-index: 2147483647; font: 12px var(--t-font-sans, system-ui); padding: 2px 8px; border: 0; border-radius: 6px; background: var(--t-primary, #2f6fe4); color: var(--t-primary-foreground, #fff); cursor: pointer";
			// The press keeps the selection.
			b.addEventListener("mousedown", (ev) => ev.preventDefault());
			b.addEventListener("click", () => {
				const anchor = this.#range ? quoteAnchor(content, this.#range, this.#text) : null;
				this.#hidePick();
				if (anchor) this.trebi.emit("comment.pick", { anchor });
			});
			this.#pick = b;
		}
		// The button sits at the end of the selection, or under the doc when the range has no box.
		const box = r.getBoundingClientRect();
		const at = box.width || box.height ? box : this.doc.getBoundingClientRect();
		this.#pick.style.left = `${Math.round(at.right)}px`;
		this.#pick.style.top = `${Math.round(at.bottom)}px`;
		this.doc.ownerDocument.body.append(this.#pick);
	};

	readonly #onKey = (e: KeyboardEvent): void => {
		if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
		const field = (e.target as Element | null)?.closest?.(
			"input, textarea, select, [contenteditable]",
		);
		if (e.key === "Escape" && this.#comment) this.trebi.emit("comment.key", { key: "Escape" });
		else if (e.key === "c" && !field) this.trebi.emit("comment.key", { key: "c" });
	};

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
