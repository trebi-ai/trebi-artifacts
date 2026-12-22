// The comment mode of the canvas viewer: the pins of the threads on their boards, the probe of
// the board under the pointer, the outline of the element that it hits, the region of a drag,
// and the picks of the surface and of the labels of the boards. The viewer loads this chunk at
// the first comment event of the host, so a canvas with no comments pays nothing.
import type {
	Anchor,
	AnchorReport,
	Box,
	DOMSnapshot,
	ElementAnchor,
	ImageBox,
	Pin,
} from "../runtime/protocol";
import { nearestBoard, regionBoard, toCanvas } from "./anchors";
import { type Camera, type CanvasDoc, isInteractive, type Rect } from "./camera";
import type { CanvasHost } from "./canvas";

const PROTOCOL = "trebi-artifact/1";
const STYLE = `
.pn { position: absolute; z-index: 2; box-sizing: border-box; width: calc(20px * var(--inv)); height: calc(20px * var(--inv)); margin: calc(-10px * var(--inv)) 0 0 calc(-10px * var(--inv)); border-radius: 50%; background: var(--t-primary); color: var(--t-primary-foreground); font: 700 calc(11px * var(--inv))/calc(20px * var(--inv)) var(--t-font-sans); text-align: center; pointer-events: none; }
.pn.done { background: var(--t-muted-foreground); }
.hb { position: absolute; z-index: 2; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-primary); border-radius: calc(4px * var(--inv)); pointer-events: none; }
.rb { position: absolute; z-index: 3; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-wait, #e9a21a); border-radius: calc(4px * var(--inv)); background: color-mix(in oklch, var(--t-wait, #e9a21a) 12%, transparent); pointer-events: none; }
.ht { position: absolute; left: 50%; bottom: 12px; z-index: 2; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: var(--t-foreground); color: var(--t-background); font-size: 12px; white-space: nowrap; pointer-events: none; }
.ht[hidden] { display: none; }
:host([data-comment]) .lb { pointer-events: auto; }
:host([data-comment]) .vp { cursor: crosshair; }
.pt { position: absolute; z-index: 2; transform: translate(-50%, 0); margin-top: calc(11px * var(--inv)); padding: calc(1px * var(--inv)) calc(5px * var(--inv)); border-radius: calc(999px * var(--inv)); background: var(--t-panel); color: var(--t-foreground); font: 600 calc(10px * var(--inv))/1.3 var(--t-font-sans); white-space: nowrap; pointer-events: none; }
`;

/** The camera and the boards of the canvas, as they are now. */
export interface CanvasView {
	camera(): Camera;
	doc(): CanvasDoc;
}

/** A pin of a board: its number (the number of its thread in the tray) and the box of its element in the pixels of the board. */
interface BoardPin {
	pin: Pin;
	n: number;
	box?: Box;
}

/** The posts to a frame of the viewer. An event with no data has no data field. */
const send = (frame: HTMLIFrameElement, name: string, data?: unknown): void =>
	frame.contentWindow?.postMessage(
		{ v: PROTOCOL, type: "event", name, ...(data === undefined ? {} : { data }) },
		"*",
	);

const round = (r: Rect): Rect => ({
	x: Math.round(r.x),
	y: Math.round(r.y),
	w: Math.round(r.w),
	h: Math.round(r.h),
});

/** A resolved thread, and a thread whose anchor is missing in this version, has no pin. */
const gone = (pin: Pin): boolean => pin.state === "resolved" || pin.match?.status === "missing";

/** A rectangle of the canvas or of a board, as a node that the surface or the board holds. */
function mark(doc: Document, r: Rect): HTMLElement {
	const el = doc.createElement("div");
	el.className = "rb";
	el.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
	return el;
}

export class Pins {
	readonly #host: HTMLElement;
	readonly #bridge: CanvasHost;
	readonly #view: CanvasView;
	readonly #root: ShadowRoot;
	readonly #vp: HTMLElement;
	readonly #surface: HTMLElement;
	#on = false;
	/** The pins of each board, by the path of the board. */
	readonly #pins = new Map<string, BoardPin[]>();
	/** The pins of canvas positions, which are on no board. */
	#free: BoardPin[] = [];
	#hit: HTMLElement | null = null;
	#hint: HTMLElement;
	#down: { x: number; y: number; held: boolean; box: HTMLElement | null } | null = null;
	/** The frame of the board that got the last probe: it hides its loupe when the pointer leaves. */
	#probed: HTMLIFrameElement | null = null;
	/** The region that waits for the answer of the frame of its board. */
	#region: { board: string; box: Rect } | null = null;
	/** The pick of the stage in Play that waits for the copy of the DOM of the board. */
	#waiting: { anchor: Anchor; board: string } | null = null;

	constructor(host: HTMLElement, bridge: CanvasHost, view: CanvasView) {
		this.#host = host;
		this.#bridge = bridge;
		this.#view = view;
		this.#root = host.shadowRoot as ShadowRoot;
		this.#vp = this.#root.querySelector(".vp") as HTMLElement;
		this.#surface = this.#root.querySelector(".sf") as HTMLElement;
		const doc = host.ownerDocument;
		const style = doc.createElement("style");
		style.textContent = STYLE;
		this.#root.append(style);
		this.#hint = doc.createElement("div");
		this.#hint.className = "ht";
		this.#hint.textContent = "Zoom in to comment";
		this.#hint.hidden = true;
		this.#vp.append(this.#hint);
		// A new frame gets the pins of its board, and a new frame of Play gets the mode.
		// A load event does not leave the shadow tree.
		this.#root.addEventListener("load", (e) => this.#loaded(e.target), true);
		// In comment mode the capture takes the pointer of the surface before the viewer pans with
		// it. The listener is on the root of the shadow tree: there the target is the node of the
		// tree, and the capture comes before the handlers of the viewer.
		this.#root.addEventListener("pointerdown", this.#take as EventListener, true);
		this.#vp.addEventListener("pointerdown", (e) => {
			this.#down = { x: e.clientX, y: e.clientY, held: false, box: null };
		});
		this.#vp.addEventListener("pointermove", (e) => {
			this.#pointed(e, false);
			this.#dragTo(e);
		});
		this.#vp.addEventListener("pointerup", (e) => {
			if (!this.#endDrag(e)) this.#pointed(e, true);
		});
		this.#vp.addEventListener("pointercancel", (e) => this.#endDrag(e));
		this.#vp.addEventListener("pointerout", (e) => {
			if (!this.#vp.contains(e.relatedTarget as Node | null)) this.#leave();
		});
		// In comment mode a double-click is two picks: it does not start Play.
		this.#vp.addEventListener("dblclick", (e) => this.#on && e.stopImmediatePropagation(), true);
		// The keys: Escape ends comment mode first, and a plain `c` changes the mode. The viewer then
		// gets no key. The listener is on the root of the shadow tree, where the target is the node
		// of the tree.
		this.#root.addEventListener("keydown", this.#key as EventListener, true);
		// A new page or a merge makes new boards: their pins draw again. The pins and the boxes of the chunk do not count.
		new MutationObserver((records) => {
			const nodes = records.flatMap((r) => [...r.addedNodes, ...r.removedNodes]);
			if (nodes.some((n) => n instanceof Element && !n.matches(".pn, .rb"))) this.#drawAll();
		}).observe(this.#surface, { childList: true });
	}

	/** Comment mode on or off. The frame of Play gets the mode, so it takes the picks itself. */
	mode(on: boolean): void {
		this.#on = on;
		this.#host.toggleAttribute("data-comment", on);
		const play = this.#root.querySelector<HTMLIFrameElement>(".ps iframe");
		if (play) send(play, "comment.mode", { on });
		if (!on) {
			this.#hitBox(null);
			this.#hint.hidden = true;
			this.#down = null;
			this.#region = null;
			this.#waiting = null;
		}
		this.#drawAll();
	}

	/** The pins of the threads, from the host. Each frame of a board answers the box of its elements. */
	set(pins: unknown): void {
		this.#pins.clear();
		this.#free = [];
		(Array.isArray(pins) ? pins : []).forEach((pin: Pin, i) => {
			const path = pin?.anchor?.board;
			const n = { pin, n: pin?.num ?? i + 1 };
			if (!path) this.#free.push(n);
			else this.#pins.set(path, [...(this.#pins.get(path) ?? []), n]);
		});
		this.#drawAll();
		for (const [path, list] of this.#pins) {
			const frame = this.#board(path)?.querySelector<HTMLIFrameElement>("iframe:last-of-type");
			if (frame) send(frame, "comment.pins", { pins: list.map((p) => p.pin) });
		}
	}

	/** A frame answered the viewer: the box under the pointer, a pick, the elements under a region, the boxes of the pins, or the copy of its DOM. */
	board(name: string, data: unknown, path: string): void {
		const d = (data ?? {}) as {
			box?: Box;
			anchor?: Anchor;
			reports?: AnchorReport[];
			boxes?: Record<string, Box>;
			under?: ElementAnchor[];
			image?: ImageBox;
			html?: string;
		};
		if (name === "comment.hit") {
			this.#hitBox(path, d.box);
			return;
		}
		if (name === "comment.anchored") {
			// The board measured the anchors of its pins. The host gets the reports with the board on each anchor.
			const reports = (Array.isArray(d.reports) ? d.reports : []) as AnchorReport[];
			this.#bridge.emit("comment.anchored", {
				reports: reports.map((r) => ({
					...r,
					...(r.anchor ? { anchor: { ...r.anchor, board: path } } : {}),
				})),
			});
			return;
		}
		if (name === "comment.under") {
			const region = this.#region;
			if (region?.board === path) {
				const { board, box } = region;
				this.#region = null;
				this.#pick({
					board,
					region: box,
					...(d.under?.length ? { under: d.under } : {}),
					...(d.image ? { image: d.image } : {}),
				});
			}
			return;
		}
		if (name === "comment.snapshotted") {
			const w = this.#waiting;
			const spec = this.#view.doc().boards[path];
			if (!w || w.board !== path) return;
			this.#waiting = null;
			this.#pick(
				w.anchor,
				typeof d.html === "string" && spec
					? {
							html: d.html,
							board: path,
							viewport: { w: Math.round(spec.w), h: Math.round(spec.h) },
						}
					: undefined,
			);
			return;
		}
		if (name === "comment.pick") {
			if (!d.anchor) return;
			const anchor: Anchor = { ...d.anchor, board: path };
			delete anchor.viewport;
			// In Play, an interactive board can show a state that its file does not: its frame sends a copy of its DOM with the pick.
			const spec = this.#view.doc().boards[path];
			const stage = this.#root.querySelector<HTMLIFrameElement>(".ps iframe");
			if (stage && spec && isInteractive(spec)) {
				this.#waiting = { anchor, board: path };
				send(stage, "comment.snapshot");
			} else this.#pick(anchor);
			return;
		}
		for (const p of this.#pins.get(path) ?? []) if (d.boxes?.[p.pin.id]) p.box = d.boxes[p.pin.id];
		this.#draw(path);
	}

	#loaded(target: EventTarget | null): void {
		if (!(target instanceof HTMLIFrameElement)) return;
		if (target.closest(".ps")) {
			if (this.#on) send(target, "comment.mode", { on: true });
			return;
		}
		const path = target.closest<HTMLElement>("[data-board]")?.dataset.board ?? "";
		const pins = this.#pins.get(path);
		if (pins) send(target, "comment.pins", { pins: pins.map((p) => p.pin) });
	}

	#board(path: string): HTMLElement | null {
		return this.#surface.querySelector<HTMLElement>(`[data-board="${CSS.escape(path)}"]`);
	}

	#pick(anchor: Anchor, snapshot?: DOMSnapshot): void {
		this.#bridge.emit("comment.pick", { anchor, ...(snapshot ? { snapshot } : {}) });
	}

	#drawAll(): void {
		const doc = this.#host.ownerDocument;
		for (const p of this.#surface.querySelectorAll(":scope > .pn, :scope > .pt")) p.remove();
		for (const p of this.#pins.keys()) this.#draw(p);
		if (!this.#on) return;
		for (const { pin, n } of this.#free) {
			const at = pin.anchor.canvas;
			if (!at || gone(pin)) continue;
			const el = this.#pin(doc, pin, n);
			el.style.left = `${at.x}px`;
			el.style.top = `${at.y}px`;
			this.#surface.append(el, ...this.#tag(doc, pin, el));
		}
	}

	/** A pin with its number, or its check when the thread is answered. */
	#pin(doc: Document, pin: Pin, n: number): HTMLElement {
		const el = doc.createElement("span");
		el.className = pin.state === "addressed" ? "pn done" : "pn";
		el.textContent = pin.state === "addressed" ? "✓" : String(n);
		return el;
	}

	/** The tag of a thread of another version under its pin: a triangle when its anchor changed, else only the version. Nothing for a thread of this version. */
	#tag(doc: Document, pin: Pin, el: HTMLElement): HTMLElement[] {
		if (!pin.match || pin.match.version === pin.n) return [];
		const tag = doc.createElement("span");
		tag.className = "pt";
		tag.textContent = `${pin.match.status === "changed" ? "▲ " : ""}from v${pin.n}`;
		tag.style.left = el.style.left;
		tag.style.top = el.style.top;
		return [tag];
	}

	/** Draws the pins of a board inside its box. A region is its box, with the pin at its top right corner. A pixel is a pin at the pixel. A board is a pin on its label. An element is a pin at the top right corner of the element, or at the label when the box is not known. A resolved thread has no pin. */
	#draw(path: string): void {
		const board = this.#board(path);
		if (!board) return;
		for (const p of board.querySelectorAll(".pn, .rb, .pt")) p.remove();
		if (!this.#on) return;
		const doc = board.ownerDocument;
		const b = board.getBoundingClientRect();
		// The pixels of the board from the pixels of the screen.
		const k = board.offsetWidth / b.width;
		for (const { pin, n, box } of this.#pins.get(path) ?? []) {
			if (gone(pin)) continue;
			const a = pin.anchor;
			const el = this.#pin(doc, pin, n);
			if (a.region) {
				board.append(mark(doc, a.region));
				el.style.left = `${a.region.x + a.region.w}px`;
				el.style.top = `${a.region.y}px`;
			} else if (a.point) {
				el.style.left = `${box?.x ?? 0}px`;
				el.style.top = `${box?.y ?? 0}px`;
			} else if (!a.element && !a.quote && !a.block) {
				// The mark of a board sits at the right end of its label, or at the corner of the board when the label is hidden.
				const label = board.querySelector<HTMLElement>(".lb");
				const l = label && !label.hidden ? label.getBoundingClientRect() : b;
				el.style.left = `${(l.right - b.left) * k}px`;
				el.style.top = `${(l.top + l.height / 2 - b.top) * k}px`;
			} else {
				el.style.left = `${box ? box.x + box.w : 0}px`;
				el.style.top = `${box?.y ?? 0}px`;
			}
			board.append(el, ...this.#tag(doc, pin, el));
		}
	}

	/** The outline of the element under the pointer, inside the box of its board. */
	#hitBox(path: string | null, box?: Box): void {
		this.#hit?.remove();
		this.#hit = null;
		const board =
			path && box && this.#surface.querySelector<HTMLElement>(`[data-board="${CSS.escape(path)}"]`);
		if (!board || !box) return;
		const el = board.ownerDocument.createElement("div");
		el.className = "hb";
		el.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
		board.append(el);
		this.#hit = el;
	}

	/** In comment mode the surface takes the pointer: a drag makes a region, and the viewer does not pan. */
	readonly #take = (e: PointerEvent): void => {
		if (!this.#on || e.button !== 0 || !this.#vp.contains(e.target as Node | null)) return;
		e.stopPropagation();
		this.#down = { x: e.clientX, y: e.clientY, held: true, box: null };
		this.#vp.setPointerCapture(e.pointerId);
	};

	/** The pointer moves while it is down in comment mode. Past 4 screen pixels, the box of the region follows it, in the space of the canvas. */
	#dragTo(e: PointerEvent): void {
		const d = this.#down;
		if (!d?.held) return;
		if (!d.box && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
		const a = toCanvas(this.#view.camera(), { x: d.x, y: d.y });
		const b = toCanvas(this.#view.camera(), { x: e.clientX, y: e.clientY });
		d.box ??= this.#surface.appendChild(mark(this.#host.ownerDocument, { x: 0, y: 0, w: 0, h: 0 }));
		d.box.style.cssText = `left:${Math.min(a.x, b.x)}px;top:${Math.min(a.y, b.y)}px;width:${Math.abs(a.x - b.x)}px;height:${Math.abs(a.y - b.y)}px`;
	}

	/** The pointer goes up or stops. A drag becomes a region on the board with the largest overlap: its frame gives the elements and the picture under it. A region on no board is a canvas position at its middle. True when the pointer was held. */
	#endDrag(e: PointerEvent): boolean {
		const d = this.#down;
		this.#down = null;
		d?.box?.remove();
		if (!d?.held) return false;
		if (this.#vp.hasPointerCapture(e.pointerId)) this.#vp.releasePointerCapture(e.pointerId);
		if (!d.box) return false;
		const c = this.#view.camera();
		const a = toCanvas(c, { x: d.x, y: d.y });
		const b = toCanvas(c, { x: e.clientX, y: e.clientY });
		const r = round({
			x: Math.min(a.x, b.x),
			y: Math.min(a.y, b.y),
			w: Math.abs(a.x - b.x),
			h: Math.abs(a.y - b.y),
		});
		const hit = regionBoard(this.#view.doc(), r);
		if (!hit) {
			const at = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
			const near = nearestBoard(this.#view.doc(), at);
			this.#pick({ canvas: at, ...(near ? { near } : {}) });
			return true;
		}
		const frame = this.#board(hit.board)?.querySelector<HTMLIFrameElement>("iframe:last-of-type");
		// A board with no frame gives a region with no elements under it.
		if (!frame) this.#pick({ board: hit.board, region: hit.box });
		else {
			this.#region = hit;
			send(frame, "comment.region", { box: hit.box });
		}
		return true;
	}

	/** The pointer left the boards: the frame of the last one hides its loupe and its outline. */
	#leave(): void {
		if (this.#probed) send(this.#probed, "comment.probe", { x: -1, y: -1 });
		this.#probed = null;
	}

	/** The pointer is at a point of the viewport. A board with a frame gets a probe, with the zoom of the canvas; a board with no frame shows the hint. A click on the label of a board points at the board, and a click on the ground at a canvas position. */
	#pointed(e: PointerEvent, pick: boolean): void {
		if (!this.#on) return;
		const target = e.target as Element;
		const board = target.closest<HTMLElement>("[data-board]");
		// The outline of another board goes, and the loupe of the board that the pointer left.
		if (this.#hit && !board?.contains(this.#hit)) this.#hitBox(null);
		if (!board) this.#leave();
		const frame = board?.querySelector<HTMLIFrameElement>("iframe:last-of-type");
		this.#hint.hidden = !board || !!frame;
		if (pick) {
			const path = board?.dataset.board;
			if (path && target.closest(".lb")) {
				this.#pick({ board: path });
				return;
			}
			const v = this.#vp.getBoundingClientRect();
			const p = { x: e.clientX - v.left, y: e.clientY - v.top };
			if (!board) {
				const at = toCanvas(this.#view.camera(), p);
				const near = nearestBoard(this.#view.doc(), at);
				this.#pick({ canvas: at, ...(near ? { near } : {}) });
				return;
			}
		}
		if (!board || !frame) return;
		// The pixels of the board: the frame is scaled with the surface.
		const r = frame.getBoundingClientRect();
		const x = ((e.clientX - r.left) * frame.offsetWidth) / r.width;
		const y = ((e.clientY - r.top) * frame.offsetHeight) / r.height;
		this.#probed = frame;
		send(frame, "comment.probe", {
			x,
			y,
			zoom: this.#view.camera().zoom,
			...(pick ? { pick: true } : {}),
		});
	}

	readonly #key = (e: KeyboardEvent): void => {
		const field = (e.target as Element | null)?.closest(
			"input, textarea, select, [contenteditable]",
		);
		const board = (e.target as Element | null)?.closest<HTMLElement>("[data-board]");
		if (this.#on && e.key === "Enter" && board) {
			// Enter on a board that has the focus points at the board.
			e.stopPropagation();
			e.preventDefault();
			this.#pick({ board: board.dataset.board ?? "" });
		} else if (this.#on && e.key === "Escape") {
			e.stopPropagation();
			this.#bridge.emit("comment.key", { key: "Escape" });
		} else if (e.key === "c" && !e.ctrlKey && !e.metaKey && !e.altKey && !field) {
			e.stopPropagation();
			this.#bridge.emit("comment.key", { key: "c" });
		}
	};
}
