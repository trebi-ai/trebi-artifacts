// The comment mode of the canvas viewer: the pins of the threads on their boards, the probe of
// the board under the pointer, and the outline of the element that it hits. The viewer loads
// this chunk at the first comment event of the host, so a canvas with no comments pays nothing.
import type { Anchor, Box, Pin } from "../runtime/protocol";
import type { CanvasHost } from "./canvas";

const PROTOCOL = "trebi-artifact/1";
const STYLE = `
.pn { position: absolute; z-index: 2; box-sizing: border-box; width: calc(20px * var(--inv)); height: calc(20px * var(--inv)); margin: calc(-10px * var(--inv)) 0 0 calc(-10px * var(--inv)); border-radius: 50%; background: var(--t-primary); color: var(--t-primary-foreground); font: 700 calc(11px * var(--inv))/calc(20px * var(--inv)) var(--t-font-sans); text-align: center; pointer-events: none; }
.pn.done { background: var(--t-muted-foreground); }
.hb { position: absolute; z-index: 2; box-sizing: border-box; border: calc(2px * var(--inv)) dashed var(--t-primary); border-radius: calc(4px * var(--inv)); pointer-events: none; }
.ht { position: absolute; left: 50%; bottom: 12px; z-index: 2; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px; background: var(--t-foreground); color: var(--t-background); font-size: 12px; white-space: nowrap; pointer-events: none; }
.ht[hidden] { display: none; }
`;

/** A pin of a board: its number (the number of its thread in the tray) and the box of its element in the pixels of the board. */
interface BoardPin {
	pin: Pin;
	n: number;
	box?: Box;
}

/** The posts to a frame of the viewer. */
const send = (frame: HTMLIFrameElement, name: string, data: unknown): void =>
	frame.contentWindow?.postMessage({ v: PROTOCOL, type: "event", name, data }, "*");

export class Pins {
	readonly #host: HTMLElement;
	readonly #bridge: CanvasHost;
	readonly #root: ShadowRoot;
	readonly #vp: HTMLElement;
	readonly #surface: HTMLElement;
	#on = false;
	/** The pins of each board, by the path of the board. */
	readonly #pins = new Map<string, BoardPin[]>();
	#hit: HTMLElement | null = null;
	#hint: HTMLElement;
	#down = { x: 0, y: 0 };

	constructor(host: HTMLElement, bridge: CanvasHost) {
		this.#host = host;
		this.#bridge = bridge;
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
		host.addEventListener("load", (e) => this.#loaded(e.target), true);
		this.#vp.addEventListener("pointerdown", (e) => {
			this.#down = { x: e.clientX, y: e.clientY };
		});
		this.#vp.addEventListener("pointermove", (e) => this.#pointed(e, false));
		this.#vp.addEventListener("pointerup", (e) => {
			if (Math.hypot(e.clientX - this.#down.x, e.clientY - this.#down.y) < 3)
				this.#pointed(e, true);
		});
		// In comment mode a double-click is two picks: it does not start Play.
		this.#vp.addEventListener("dblclick", (e) => this.#on && e.stopImmediatePropagation(), true);
		// The keys: Escape ends comment mode first, and a plain `c` changes the mode. The viewer then gets no key.
		this.#host.addEventListener("keydown", this.#key, true);
		// A new page or a merge makes new boards: their pins draw again.
		new MutationObserver(() => this.#drawAll()).observe(this.#surface, { childList: true });
	}

	/** Comment mode on or off. The frame of Play gets the mode, so it takes the picks itself. */
	mode(on: boolean): void {
		this.#on = on;
		const play = this.#root.querySelector<HTMLIFrameElement>(".ps iframe");
		if (play) send(play, "comment.mode", { on });
		if (!on) {
			this.#hitBox(null);
			this.#hint.hidden = true;
		}
		this.#drawAll();
	}

	/** The pins of the threads, from the host. Each frame of a board answers the box of its elements. */
	set(pins: unknown): void {
		this.#pins.clear();
		(Array.isArray(pins) ? pins : []).forEach((pin: Pin, i) => {
			const path = pin?.anchor?.board;
			if (path) this.#pins.set(path, [...(this.#pins.get(path) ?? []), { pin, n: i + 1 }]);
		});
		this.#drawAll();
		for (const [path, list] of this.#pins) {
			const frame = this.#board(path)?.querySelector<HTMLIFrameElement>("iframe:last-of-type");
			if (frame) send(frame, "comment.pins", { pins: list.map((p) => p.pin) });
		}
	}

	/** A frame of a board answered the viewer: the box under the pointer, a pick, or the boxes of the pins. */
	board(name: string, data: unknown, path: string): void {
		const d = (data ?? {}) as { box?: Box; anchor?: Anchor; boxes?: Record<string, Box> };
		if (name === "comment.hit") {
			this.#hitBox(path, d.box);
			return;
		}
		if (name === "comment.pick") {
			if (d.anchor) this.#bridge.emit("comment.pick", { anchor: { ...d.anchor, board: path } });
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

	#drawAll(): void {
		for (const path of this.#pins.keys()) this.#draw(path);
	}

	/** Draws the pins of a board inside its box, at the top right corner of the element of each one, or at its label when the box is not known. A resolved thread has no pin. */
	#draw(path: string): void {
		const board = this.#board(path);
		if (!board) return;
		for (const p of board.querySelectorAll(".pn")) p.remove();
		if (!this.#on) return;
		for (const { pin, n, box } of this.#pins.get(path) ?? []) {
			if (pin.state === "resolved") continue;
			const el = board.ownerDocument.createElement("span");
			el.className = pin.state === "addressed" ? "pn done" : "pn";
			el.textContent = pin.state === "addressed" ? "✓" : String(n);
			el.style.left = `${box ? box.x + box.w : 0}px`;
			el.style.top = `${box?.y ?? 0}px`;
			board.append(el);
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

	/** The pointer is at a point of the viewport over a board. A board with a frame gets a probe; a board with no frame shows the hint. */
	#pointed(e: PointerEvent, pick: boolean): void {
		if (!this.#on) return;
		const board = (e.target as Element).closest<HTMLElement>("[data-board]");
		// The outline of another board goes.
		if (this.#hit && !board?.contains(this.#hit)) this.#hitBox(null);
		const frame = board?.querySelector<HTMLIFrameElement>("iframe:last-of-type");
		this.#hint.hidden = !board || !!frame;
		if (!board || !frame) return;
		// The pixels of the board: the frame is scaled with the surface.
		const r = frame.getBoundingClientRect();
		const x = ((e.clientX - r.left) * frame.offsetWidth) / r.width;
		const y = ((e.clientY - r.top) * frame.offsetHeight) / r.height;
		send(frame, "comment.probe", pick ? { x, y, pick: true } : { x, y });
	}

	readonly #key = (e: KeyboardEvent): void => {
		const field = (e.target as Element | null)?.closest(
			"input, textarea, select, [contenteditable]",
		);
		if (this.#on && e.key === "Escape") {
			e.stopPropagation();
			this.#bridge.emit("comment.key", { key: "Escape" });
		} else if (e.key === "c" && !e.ctrlKey && !e.metaKey && !e.altKey && !field) {
			e.stopPropagation();
			this.#bridge.emit("comment.key", { key: "c" });
		}
	};
}
