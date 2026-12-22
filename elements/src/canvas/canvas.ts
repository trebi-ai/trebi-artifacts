import type { Change, HostEventData, PageEventData } from "../runtime/protocol";
import {
	type BoardSpec,
	boardOfUrl,
	boardOrder,
	boundsOf,
	type Camera,
	type CanvasDoc,
	centerOn,
	drawn,
	firstPage,
	fitCamera,
	hiddenLabels,
	isInteractive,
	LABEL_GAP,
	LABEL_LINE,
	LABEL_PX,
	NOTE_PX,
	type NoteSpec,
	noteRect,
	pageDoc,
	pan,
	playScale,
	type Rect,
	type Size,
	TITLE_PX,
	toScreen,
	visibleBoards,
	wheelAction,
	zoomAt,
} from "./camera";
import { diffBoards } from "./diff";
import type { Pins } from "./pins";
import { place } from "./place";

/** The part of the runtime that the viewer uses. The host steers Play, shows a change, and sends the comment mode with the pins of its threads. */
export interface CanvasHost {
	emit<
		N extends
			| "canvas.open"
			| "canvas.close"
			| "canvas.link"
			| "page.patched"
			| "comment.pick"
			| "comment.key"
			| "comment.anchored",
	>(name: N, data: PageEventData[N]): void;
	on<
		N extends
			| "canvas.play"
			| "canvas.stop"
			| "files.changed"
			| "live.jump"
			| "comment.mode"
			| "comment.pins",
	>(name: N, fn: (data: HostEventData[N]) => void): () => void;
}

export interface CanvasOptions {
	/** The folder of canvas.json and the boards. The default is the base of the document. */
	base?: URL;
	host?: CanvasHost | null;
	/** At most this many boards show a live frame. */
	maxFrames?: number;
	/** A board shows a frame only when its screen width is at least this many pixels. */
	minFrameWidth?: number;
}

export type CanvasState = "loading" | "empty" | "error" | "offline" | "ready";

const FIT_PAD = 48;
const ZOOM_STEP = 1.25;
const KEY_PAN = 80;
const FRAME_DELAY_MS = 120;
const PLAY_PAD = 24;
/** The life of the Updated mark of a board: the life of the pill of the host page. */
const MARK_MS = 8000;
/** The life of the ring that a jump draws. */
const RING_MS = 1200;
const PROTOCOL = "trebi-artifact/1";
const ARROW =
	'<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLAY =
	'<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';

/** The gesture events of WebKit: a trackpad pinch in Safari and in Trebi.app. */
interface WebKitGestureEvent extends UIEvent {
	scale: number;
	clientX: number;
	clientY: number;
}

const STYLE = `
:host { display: block; position: relative; overflow: clip; height: 100%; color: var(--t-foreground); font: 13px/1.4 var(--t-font-sans); }
.vp { position: absolute; inset: 0; overflow: clip; outline: none; touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab;
	background-color: var(--t-background); background-image: radial-gradient(var(--t-border-strong) 1px, transparent 1px); background-size: 16px 16px; }
.vp.drag { cursor: grabbing; }
.sf { position: absolute; left: 0; top: 0; transform-origin: 0 0; --inv: 1; }
.bd { position: absolute; box-sizing: border-box; background: var(--t-panel); border: calc(1px * var(--inv)) solid color-mix(in oklch, var(--t-foreground) 32%, transparent); box-shadow: 0 calc(2px * var(--inv)) calc(10px * var(--inv)) rgb(0 0 0 / 0.22); border-radius: calc(4px * var(--inv)); outline: none; }
.bd:focus-visible, .bd:focus { box-shadow: 0 0 0 calc(2px * var(--inv)) var(--t-primary), 0 calc(2px * var(--inv)) calc(10px * var(--inv)) rgb(0 0 0 / 0.22); }
.lb { position: absolute; left: 0; bottom: 100%; max-width: 100%; margin-bottom: calc(${LABEL_GAP}px * var(--inv)); display: flex; align-items: center; gap: calc(6px * var(--inv)); overflow: hidden; font-size: calc(${LABEL_PX}px * var(--inv)); line-height: ${LABEL_LINE}; color: var(--t-muted-foreground); white-space: nowrap; pointer-events: none; }
.lt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.tg { flex: none; padding: calc(1px * var(--inv)) calc(8px * var(--inv)); font-size: calc(11px * var(--inv)); font-weight: 600; line-height: 1.3; color: var(--t-primary-foreground); background: var(--t-primary); border-radius: 999px; }
.it { flex: none; display: inline-flex; align-items: center; gap: calc(4px * var(--inv, 1)); padding: calc(1px * var(--inv, 1)) calc(6px * var(--inv, 1)); font-size: calc(11px * var(--inv, 1)); font-weight: 600; line-height: 1.3; color: var(--t-foreground); border: calc(1px * var(--inv, 1)) solid var(--t-border-strong); border-radius: 999px; }
.it[hidden] { display: none; }
.it svg, .pp svg { width: calc(10px * var(--inv, 1)); height: calc(10px * var(--inv, 1)); }
.bd.ix .lb { max-width: calc(100% - 64px * var(--inv)); }
.cd { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 8%; box-sizing: border-box; text-align: center; color: var(--t-muted-foreground); font-size: calc(14px * var(--inv)); overflow: hidden; }
.bd iframe { position: absolute; left: 0; top: 0; border: 0; background: #fff; pointer-events: none; border-radius: inherit; }
.bd.fl { border-color: transparent; }
.bd.fl:not(:focus) { box-shadow: none; }
.bd.pd { border-style: dashed; }
.bd.pd .cd { color: var(--t-muted-foreground); }
iframe.ld { opacity: 0; }
.bd.ld .cd { flex-direction: column; gap: calc(10px * var(--inv)); }
:host([data-state="loading"]) .st::before, .bd.ld .cd::after, .ps.ld::after { content: ""; box-sizing: border-box; width: calc(20px * var(--inv, 1)); height: calc(20px * var(--inv, 1)); border: calc(2px * var(--inv, 1)) solid var(--t-border-strong); border-top-color: var(--t-primary); border-radius: 50%; animation: spin 0.8s linear infinite; }
.ps.ld::after { position: absolute; left: 50%; top: 50%; margin: -10px 0 0 -10px; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .st::before, .cd::after, .ps::after { animation-duration: 3s !important; } }
.pp { position: absolute; display: none; align-items: center; gap: calc(4px * var(--inv)); z-index: 1; transform: translate(-100%, -100%); font: inherit; font-size: calc(11px * var(--inv)); line-height: 1.3; padding: calc(1px * var(--inv)) calc(6px * var(--inv)); color: var(--t-foreground); background: var(--t-panel); border: calc(1px * var(--inv)) solid var(--t-border); border-radius: calc(4px * var(--inv)); cursor: pointer; }
.bd.ix + .pp { display: inline-flex; }
.pp.hd { display: none !important; }
.sh { position: absolute; inset: 0; z-index: 1; }
.nt { position: absolute; width: max-content; white-space: pre-wrap; overflow-wrap: anywhere; pointer-events: none; color: var(--t-muted-foreground); font-size: ${NOTE_PX}px; line-height: 1.3; }
.nt.t1 { color: var(--t-foreground); font-size: ${TITLE_PX}px; font-weight: 600; line-height: 1.15; }
.zc { position: absolute; right: 12px; bottom: 12px; z-index: 2; display: flex; gap: 2px; align-items: center; padding: 2px; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: 6px; font-size: 11px; }
.zc button { font: inherit; color: var(--t-foreground); background: none; border: 0; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.zc button:hover { background: var(--t-accent); }
.zc button:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
.zc .fit { border-left: 1px solid var(--t-border); border-radius: 0 4px 4px 0; }
.zc output { padding: 2px 6px; min-width: 3.5em; text-align: center; color: var(--t-muted-foreground); font-variant-numeric: tabular-nums; }
.st { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; padding: 24px; text-align: center; color: var(--t-muted-foreground); }
:host([data-state="loading"]) .st, :host([data-state="empty"]) .st, :host([data-state="error"]) .st, :host([data-state="offline"]) .st { display: flex; }
:host([data-state="error"]) .st { color: var(--t-fail); }
:host(:not([data-state="ready"])) .zc, :host(:not([data-state="ready"])) .sf { display: none; }
.pl { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; background: var(--t-background); outline: none; }
.pl[hidden] { display: none; }
.pb { display: flex; align-items: center; gap: 4px; padding: 6px 8px; border-bottom: 1px solid var(--t-border); background: var(--t-panel); font-size: 12px; }
.pb button { font: inherit; color: var(--t-foreground); background: none; border: 0; border-radius: 4px; padding: 3px 8px; cursor: pointer; width: auto; }
.pb button:hover:not(:disabled) { background: var(--t-accent); }
.pb button:disabled { opacity: 0.4; cursor: default; }
.pb button:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
.pb .bk { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.pt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; padding-left: 8px; }
.pb .sp { flex: 1; }
.pb output { color: var(--t-muted-foreground); font-variant-numeric: tabular-nums; padding: 0 6px; white-space: nowrap; }
.ps { position: relative; flex: 1; overflow: hidden; }
.ps iframe { position: absolute; border: 0; background: #fff; transform-origin: 0 0; box-shadow: 0 1px 12px rgb(0 0 0 / 0.25); }
`;

interface BoardView {
	path: string;
	spec: BoardSpec;
	el: HTMLElement;
	/** The Play button over the label. It shows only when the board is interactive. */
	play: HTMLElement;
	label: HTMLElement;
	/** The Interactive tag of the label. It shows only when the board is interactive. */
	tag: HTMLElement;
	/** The Updated mark at the end of the label. A patch shows it; it goes away with the pill of the host. */
	mark: HTMLElement;
	markTimer: ReturnType<typeof setTimeout> | null;
	/** The changes of the last patch of the board: a jump goes to the first one. */
	changes: Change[];
	/** The card that shows the title, or the placeholder text. */
	card: HTMLElement;
	frame: HTMLIFrameElement | null;
	/** A new frame that loads for the board. It takes the place of frame at its load, so that a live change shows no spinner. */
	pending: HTMLIFrameElement | null;
	/** A change came while the pending frame loads: the frame gets it when it says page.live. */
	stale: boolean;
	/** True when the file of the board answers 404: the card says "Not drawn yet". */
	placeholder: boolean;
}

/** The board in Play and its frame. A link to another file of the bundle shows in the same stage. */
interface PlayView {
	path: string;
	frame: HTMLIFrameElement;
}

/**
 * The viewer of a canvas: the boards of canvas.json on one surface with pan and zoom. Each
 * visible board shows its HTML file in a sandboxed frame. Play shows one board at a time in a
 * layer over the canvas, in the order of the boards. The viewer tells the host about each
 * change of Play with canvas.open and canvas.close. The host steers it with canvas.play and
 * canvas.stop.
 */
export class CanvasViewer {
	readonly #host: HTMLElement;
	readonly #root: ShadowRoot;
	readonly #vp: HTMLElement;
	readonly #surface: HTMLElement;
	readonly #status: HTMLElement;
	readonly #readout: HTMLOutputElement;
	readonly #base: URL;
	readonly #bridge: CanvasHost | null;
	readonly #maxFrames: number;
	readonly #minFrameWidth: number;
	readonly #resize: ResizeObserver;
	readonly #layer: HTMLElement;
	readonly #stage: HTMLElement;
	readonly #playTitle: HTMLElement;
	/** The Interactive tag of the Play bar. */
	readonly #playTag: HTMLElement;
	readonly #playCount: HTMLOutputElement;
	readonly #prev: HTMLButtonElement;
	readonly #next: HTMLButtonElement;
	readonly #offHost: (() => void)[] = [];
	#play: PlayView | null = null;
	/** A canvas.play of the host that came before the canvas loaded. */
	#pendingPlay: { board?: string } | null = null;
	/** The frames of the first sync after show() that did not load yet. null until that sync. */
	#firstFrames: Set<HTMLIFrameElement> | null = null;
	#framesDone = false;
	#framesWaiters: (() => void)[] = [];
	#gesture: { scale: number; at: { x: number; y: number } } | null = null;
	#doc: CanvasDoc = { boards: {} };
	/** The page that shows. "" when the canvas has no pages. */
	#page = "";
	#boards = new Map<string, BoardView>();
	/** The frames that said page.live: a change goes to them, and they patch themselves. */
	readonly #live = new WeakSet<HTMLIFrameElement>();
	#labels = new Map<string, HTMLElement>();
	#noteViews: { el: HTMLElement; spec: NoteSpec }[] = [];
	/** The notes of a Design canvas, for the chunk that draws them. */
	#designNotes: NoteSpec[] = [];
	/** The chunk of the Design notes and of the page switcher, once the viewer needs it. */
	#design: Promise<typeof import("./design")> | null = null;
	#noteGen = 0;
	#noteStyle: HTMLStyleElement | null = null;
	/** The note areas in world pixels, read from the layout. */
	#notes: Rect[] = [];
	/** True until the notes are read while the viewer has a size. A hidden host has no layout. */
	#notesStale = true;
	/** The zoom of the last label check. 0 forces the next check. */
	#labelZoom = 0;
	#camera: Camera = { x: 0, y: 0, zoom: 1 };
	#view: Size = { w: 0, h: 0 };
	#fitted = true;
	#frameTimer: ReturnType<typeof setTimeout> | null = null;
	#drag: { id: number; x: number; y: number; moved: boolean } | null = null;
	#comment = false;
	#chunk: Promise<Pins> | null = null;

	constructor(host: HTMLElement, opts: CanvasOptions = {}) {
		this.#host = host;
		this.#base = opts.base ?? new URL(host.ownerDocument.baseURI);
		this.#bridge = opts.host ?? null;
		this.#maxFrames = opts.maxFrames ?? 16;
		this.#minFrameWidth = opts.minFrameWidth ?? 160;
		this.#root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		const doc = host.ownerDocument;
		const style = doc.createElement("style");
		style.textContent = STYLE;
		this.#vp = el(doc, "div", "vp");
		this.#vp.tabIndex = 0;
		this.#vp.setAttribute("role", "application");
		this.#vp.setAttribute("aria-roledescription", "canvas");
		this.#surface = el(doc, "div", "sf");
		this.#status = el(doc, "div", "st");
		this.#vp.append(this.#surface, this.#status);
		const zc = el(doc, "div", "zc");
		this.#readout = doc.createElement("output");
		this.#readout.setAttribute("aria-live", "polite");
		zc.append(
			button(doc, "−", "Zoom out", () => this.zoomBy(1 / ZOOM_STEP)),
			this.#readout,
			button(doc, "+", "Zoom in", () => this.zoomBy(ZOOM_STEP)),
			button(doc, "Fit", "Show all boards", () => this.fit(), "fit"),
			button(doc, "Play", "Play the boards", () => this.play()),
		);
		this.#layer = el(doc, "div", "pl");
		this.#layer.hidden = true;
		this.#layer.tabIndex = -1;
		this.#layer.setAttribute("role", "region");
		this.#layer.setAttribute("aria-label", "Play");
		const bar = el(doc, "div", "pb");
		const back = button(doc, "Back to the canvas", "Back to the canvas", () => this.stop(), "bk");
		back.title = "Back to the canvas (Esc)";
		back.insertAdjacentHTML("afterbegin", ARROW);
		this.#playTitle = el(doc, "span", "pt");
		this.#playTag = interactiveTag(doc);
		this.#playTag.hidden = true;
		this.#playCount = doc.createElement("output");
		this.#prev = button(doc, "‹", "Previous board", () => this.step(-1));
		this.#next = button(doc, "›", "Next board", () => this.step(1));
		bar.append(
			back,
			this.#playTitle,
			this.#playTag,
			el(doc, "span", "sp"),
			this.#playCount,
			this.#prev,
			this.#next,
			button(doc, "↺", "Restart from the first board", () => this.restart()),
		);
		this.#stage = el(doc, "div", "ps");
		this.#layer.append(bar, this.#stage);
		this.#root.replaceChildren(style, this.#vp, zc, this.#layer);
		this.#listen();
		this.#resize = new ResizeObserver(() => {
			this.#measure();
			this.#placePlay();
		});
		this.#resize.observe(this.#vp);
		this.#resize.observe(this.#stage);
		const bridge = this.#bridge;
		if (bridge) {
			this.#offHost.push(
				bridge.on("canvas.play", (d) =>
					this.#hostPlay(typeof d?.board === "string" ? d.board : undefined),
				),
				bridge.on("canvas.stop", () => {
					this.#pendingPlay = null;
					this.stop();
				}),
				bridge.on("live.jump", (d) => {
					if (typeof d?.board === "string") this.#jump(d.board);
				}),
				bridge.on("comment.mode", (d) => {
					this.#comment = !!d?.on;
					void this.#loadPins().then((p) => p.mode(this.#comment));
				}),
				bridge.on("comment.pins", (d) => void this.#loadPins().then((p) => p.set(d?.pins))),
			);
		}
		doc.defaultView?.addEventListener("message", this.#onBoardMessage);
		doc.defaultView?.addEventListener("keydown", this.#onBodyKey);
		this.#setState("loading");
	}

	get camera(): Camera {
		return { ...this.#camera };
	}

	get title(): string {
		return this.#doc.title ?? "";
	}

	/** The page that shows. "" when the canvas has no pages. */
	get page(): string {
		return this.#page;
	}

	get state(): CanvasState {
		return this.#host.getAttribute("data-state") as CanvasState;
	}

	/** The board in Play, or null. */
	get playing(): string | null {
		return this.#play?.path ?? null;
	}

	/** Reads canvas.json from the base and shows it. */
	async load(src = "canvas.json"): Promise<void> {
		this.#setState("loading");
		let res: Response;
		try {
			res = await fetch(new URL(src, this.#base));
		} catch (err) {
			if (err instanceof TypeError || navigator.onLine === false)
				this.#setState("offline", "You are offline");
			else this.#setState("error", String(err));
			return;
		}
		const text = await res.text();
		let body: unknown = null;
		try {
			body = JSON.parse(text);
		} catch {
			// The text below names the fault.
		}
		if (!res.ok) {
			const message = (body as { error?: { message?: string } } | null)?.error?.message;
			this.#setState("error", message ?? `Could not read ${src} (${res.status})`);
			return;
		}
		if (body === null || typeof body !== "object" || Array.isArray(body)) {
			this.#setState("error", `${src} is not a canvas`);
			return;
		}
		this.show(body as CanvasDoc);
	}

	/** Shows a canvas. The first page shows, then the launch view. */
	show(canvas: CanvasDoc): void {
		this.#doc = { ...canvas, boards: canvas.boards ?? {} };
		this.#page = firstPage(this.#doc);
		this.#render();
		const launch = this.#doc.launch;
		if (launch?.view === "focused" && launch.file) this.play(launch.file);
	}

	/** Draws the current page: its notes and boards, then the state and the camera. */
	#render(): void {
		this.#clearFrameTimer();
		this.#boards.clear();
		this.#labels.clear();
		this.#noteViews = [];
		this.#notesStale = true;
		this.#labelZoom = 0;
		this.#firstFrames = null;
		this.#framesDone = false;
		this.#endPlay();
		const doc = this.#docOf();
		const nodes = this.#noteNodes(doc);
		for (const path of boardOrder(doc)) {
			const made = this.#makeBoard(path);
			nodes.push(made.el, made.play);
			this.#labels.set(path, made.label);
			this.#boards.set(path, made);
		}
		this.#surface.replaceChildren(...nodes);
		this.#drawDesign();
		if (this.#boards.size === 0) {
			this.#setState("empty", "This canvas has no artboards. Ask the owner to add one.");
			return;
		}
		this.#setState("ready");
		this.#measure();
		this.fit();
		for (const path of this.#boards.keys()) void this.#probe(path);
	}

	/** The boards and notes of the current page. */
	#docOf(): CanvasDoc {
		return pageDoc(this.#doc, this.#page);
	}

	/** Shows one page of the canvas. The camera fits its boards. */
	#setPage(id: string): void {
		if (id === this.#page || !(this.#doc.pages ?? []).some((p) => p.id === id)) return;
		this.#page = id;
		this.#render();
	}

	/** Makes the note nodes of a doc: the texts. A Design note goes to the chunk that draws it. */
	#noteNodes(doc: CanvasDoc): HTMLElement[] {
		const host = this.#host.ownerDocument;
		const nodes: HTMLElement[] = [];
		this.#designNotes = [];
		for (const n of Object.values(doc.notes ?? {})) {
			if (!drawn(n) || !Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
			const kind = n.kind ?? "note";
			if (kind !== "title1" && kind !== "note") {
				this.#designNotes.push(n);
				continue;
			}
			const note = el(host, "div", kind === "title1" ? "nt t1" : "nt");
			place(note, n.x, n.y);
			if (n.maxW && n.maxW > 0) note.style.maxWidth = `${n.maxW}px`;
			if (n.maxH && n.maxH > 0) note.style.maxHeight = `${n.maxH}px`;
			if (n.size && n.size > 0) note.style.fontSize = `${n.size}px`;
			if (n.bold) note.style.fontWeight = "600";
			if (n.italic) note.style.fontStyle = "italic";
			if (n.color) note.style.color = n.color;
			if (n.fill) note.style.background = n.fill;
			note.textContent = n.text ?? "";
			if (kind === "title1") note.setAttribute("role", "heading");
			nodes.push(note);
			this.#noteViews.push({ el: note, spec: n });
		}
		return nodes;
	}

	/**
	 * Draws the Design notes and the page switcher when their chunk loads. A render or a merge
	 * of another page invalidates a chunk that is still on its way.
	 */
	#drawDesign(): void {
		const notes = this.#designNotes;
		this.#designNotes = [];
		const pages = (this.#doc.pages ?? []).length > 1;
		const gen = ++this.#noteGen;
		if (!this.#design && notes.length === 0 && !pages) return;
		if (!this.#design) this.#design = import("./design");
		const loaded = this.#design;
		void loaded.then((m) => {
			if (gen !== this.#noteGen) return;
			const doc = this.#host.ownerDocument;
			if (!this.#noteStyle) {
				this.#noteStyle = doc.createElement("style");
				this.#noteStyle.textContent = m.DESIGN_STYLE;
				this.#root.append(this.#noteStyle);
			}
			m.renderPages(this.#root, doc, this.#doc, this.#page, (id) => this.#setPage(id));
			if (notes.length === 0) return;
			const made: HTMLElement[] = [];
			for (const n of notes) {
				const note = m.designNote(doc, n, {
					file: (p) => this.boardURL(p),
					open: (h) => this.#openLink(h),
				});
				if (!note) continue;
				made.push(note);
				this.#noteViews.push({ el: note, spec: n });
			}
			// The notes of a Design canvas paint above the boards, as sticky notes do.
			this.#surface.append(...made);
			this.#notesStale = true;
			if (this.#view.w > 0 && this.#boards.size > 0) this.#readNotes();
		});
	}

	/** Makes the nodes of one board of the current doc. */
	#makeBoard(path: string): BoardView {
		const doc = this.#host.ownerDocument;
		const spec = this.#doc.boards[path] as BoardSpec;
		const title = spec.title || path;
		const board = el(doc, "div", spec.frameless ? "bd fl" : "bd");
		if (spec.radius && spec.radius > 0) board.style.borderRadius = `${spec.radius}px`;
		board.dataset.board = path;
		board.tabIndex = 0;
		board.setAttribute("role", "button");
		place(board, spec.x, spec.y, spec.w, spec.h);
		const label = el(doc, "span", "lb");
		const name = el(doc, "span", "lt");
		name.textContent = title;
		const tag = interactiveTag(doc);
		const mark = el(doc, "span", "tg");
		mark.textContent = "Updated";
		mark.hidden = true;
		label.append(name, tag, mark);
		const card = el(doc, "div", "cd");
		card.textContent = title;
		board.append(label, card, el(doc, "div", "sh"));
		// A sibling, not a child: no button inside role=button. Tab keeps one stop for each board.
		const play = button(doc, "Play", `Play from ${title}`, () => this.play(path), "pp");
		play.tabIndex = -1;
		play.insertAdjacentHTML("afterbegin", PLAY);
		place(play, spec.x + spec.w, spec.y);
		const b: BoardView = {
			path,
			spec,
			el: board,
			play,
			label,
			tag,
			mark,
			markTimer: null,
			changes: [],
			card,
			frame: null,
			pending: null,
			stale: false,
			placeholder: false,
		};
		this.#markInteractive(b);
		return b;
	}

	/**
	 * Marks an interactive board: the class ix, the tag of its label and "interactive" in its
	 * aria-label. The tag of the Play bar shows only when the board is in Play.
	 */
	#markInteractive(b: BoardView): void {
		const on = isInteractive(b.spec);
		const title = b.spec.title || b.path;
		b.el.classList.toggle("ix", on);
		b.tag.hidden = !on;
		b.el.setAttribute("aria-label", on ? `${title}, interactive` : title);
		if (this.#play?.path === b.path) this.#playTag.hidden = !on;
	}

	/**
	 * Applies a change of the files of the canvas: new boards show in place, a changed board
	 * patches itself in its frame, and the camera stays. A board whose frame did not say
	 * page.live gets a new frame. An error or an empty canvas loads again.
	 */
	async apply(paths: string[]): Promise<void> {
		if (this.state === "error" || this.state === "empty") {
			await this.load();
			return;
		}
		if (paths.includes("canvas.json")) {
			try {
				const res = await fetch(new URL("canvas.json", this.#base));
				if (res.ok) {
					const body = (await res.json()) as CanvasDoc;
					if (body !== null && typeof body === "object" && !Array.isArray(body)) this.#merge(body);
				}
			} catch {
				// A half-written file keeps the last good doc. The next change tries again.
			}
		}
		for (const path of paths) {
			const b = this.#boards.get(path);
			if (!b) continue;
			const p = this.#play;
			if (p && p.path === path) {
				if (this.#live.has(p.frame)) this.#send(p.frame, path);
				else this.#showInStage(b, this.boardURL(path).href);
				continue;
			}
			if (b.placeholder) {
				const ok = await this.#probe(path);
				if (ok) this.#syncFrames();
				continue;
			}
			// The new frame reads the file as it is now. A change that comes before its page.live waits for it.
			if (b.pending) {
				b.stale = true;
				continue;
			}
			if (b.frame && this.#live.has(b.frame)) {
				this.#send(b.frame, path);
				continue;
			}
			this.#remount(b);
		}
	}

	/** Tells the frame of a board that its file changed. The board patches itself and answers. */
	#send(frame: HTMLIFrameElement, path: string): void {
		frame.contentWindow?.postMessage(
			{ v: PROTOCOL, type: "event", name: "files.changed", data: { paths: [path] } },
			"*",
		);
	}

	/** Merges a new doc into the view: the notes and the boards change in place, the camera stays. */
	#merge(next: CanvasDoc): void {
		const hadBoards = this.#boards.size > 0;
		const old = this.#doc;
		this.#doc = { ...next, boards: next.boards ?? {} };
		const pages = this.#doc.pages ?? [];
		if (pages.length > 0 && !pages.some((p) => p.id === this.#page)) {
			this.#page = firstPage(this.#doc);
			this.#render();
			return;
		}
		const diff = diffBoards(pageDoc(old, this.#page), this.#docOf());
		for (const path of diff.removed) {
			const b = this.#boards.get(path);
			if (!b) continue;
			b.frame?.remove();
			b.pending?.remove();
			this.#unmark(b);
			b.el.remove();
			b.play.remove();
			this.#boards.delete(path);
			this.#labels.delete(path);
		}
		for (const n of this.#noteViews) n.el.remove();
		this.#noteViews = [];
		this.#surface.prepend(...this.#noteNodes(this.#docOf()));
		this.#drawDesign();
		for (const path of boardOrder(this.#docOf())) {
			const spec = this.#doc.boards[path] as BoardSpec;
			let b = this.#boards.get(path);
			if (!b) {
				b = this.#makeBoard(path);
				this.#boards.set(path, b);
				this.#labels.set(path, b.label);
				this.#surface.append(b.el, b.play);
				void this.#probe(path);
				continue;
			}
			b.spec = spec;
			b.el.classList.toggle("fl", !!spec.frameless);
			b.el.style.borderRadius = spec.radius && spec.radius > 0 ? `${spec.radius}px` : "";
			const title = spec.title || path;
			place(b.el, spec.x, spec.y, spec.w, spec.h);
			place(b.play, spec.x + spec.w, spec.y);
			this.#markInteractive(b);
			b.play.setAttribute("aria-label", `Play from ${title}`);
			(b.label.firstElementChild as HTMLElement).textContent = title;
			if (!b.placeholder) b.card.textContent = title;
			if (this.#play?.path === path) {
				this.#playTitle.textContent = title;
				this.#placePlay();
			}
		}
		this.#notesStale = true;
		if (this.#view.w > 0 && this.#boards.size > 0) this.#readNotes();
		if (!hadBoards && this.#boards.size > 0) {
			this.#setState("ready");
			this.#measure();
			this.fit();
			return;
		}
		this.#setState(this.#boards.size === 0 ? "empty" : "ready");
		this.#scheduleFrames();
	}

	/** Probes the file of a board. A 404 gives the placeholder class and the card text. */
	async #probe(path: string): Promise<boolean> {
		const b = this.#boards.get(path);
		if (!b) return false;
		let ok = false;
		try {
			const res = await fetch(this.boardURL(path), { method: "HEAD" });
			ok = res.ok;
		} catch {
			ok = false;
		}
		const was = b.placeholder;
		b.placeholder = !ok;
		b.el.classList.toggle("pd", !ok);
		if (!ok) {
			b.frame?.remove();
			b.frame = null;
			b.pending?.remove();
			b.pending = null;
			b.stale = false;
			b.el.classList.remove("ld");
			b.card.textContent = "Not drawn yet";
		} else {
			b.card.textContent = b.spec.title || b.path;
		}
		if (was !== b.placeholder) this.#syncFrames();
		return ok;
	}

	/**
	 * Makes a new frame for a board that changed and cannot patch. The old frame stays until the
	 * new one loads, so that a live change shows no spinner. The new frame reads the file as it
	 * is now; a change that comes before its page.live waits for it.
	 */
	#remount(b: BoardView): void {
		if (b.placeholder || !b.frame) return;
		const f = this.#frame(b.spec, this.boardURL(b.path).href);
		f.tabIndex = -1;
		f.classList.add("ld");
		b.pending?.remove();
		b.pending = f;
		b.stale = false;
		f.addEventListener(
			"load",
			() => {
				// A newer frame, a probe or a pan took the board: this one goes.
				if (b.pending !== f) return f.remove();
				b.pending = null;
				b.frame?.remove();
				b.frame = f;
				f.classList.remove("ld");
			},
			{ once: true },
		);
		b.el.insertBefore(f, b.el.lastChild);
	}

	/** Shows all boards. */
	fit(): void {
		this.#fitted = true;
		// With no size, the next measure with a size fits.
		if (this.#view.w === 0 || this.#view.h === 0) return;
		this.#setCamera(fitCamera(boundsOf(this.#docOf()), this.#view, FIT_PAD), true);
	}

	/** Zooms by factor around a point of the view. The default point is the middle. */
	zoomBy(factor: number, at = { x: this.#view.w / 2, y: this.#view.h / 2 }): void {
		this.#setCamera(zoomAt(this.#camera, factor, at));
	}

	panBy(dx: number, dy: number): void {
		this.#setCamera(pan(this.#camera, dx, dy));
	}

	/**
	 * Starts Play at a board, or at the first board in order. During Play it moves to that board.
	 * An unknown board, or a canvas that is not ready, does nothing.
	 */
	play(path?: string): void {
		this.#playAt(path, false, false);
	}

	/** Ends Play. The camera stays, and the last board gets the focus. */
	stop(): void {
		const last = this.#play?.path;
		if (!this.#endPlay() || last === undefined) return;
		this.#syncFrames();
		this.#boards.get(last)?.el.focus();
		this.#bridge?.emit("canvas.close", undefined);
	}

	/** Moves Play to the next or the previous board. It does nothing at the ends. */
	step(by: 1 | -1): void {
		if (!this.#play) return;
		const order = boardOrder(this.#docOf());
		const next = order[order.indexOf(this.#play.path) + by];
		if (next !== undefined) this.play(next);
	}

	/** Shows the first board in a new frame, also when Play is on it. */
	restart(): void {
		this.#playAt(boardOrder(this.#docOf())[0], false, true);
	}

	/** Resolves when each frame of the first sync after show() loaded, or at the timeout. */
	framesLoaded(timeoutMs = 3000): Promise<void> {
		if (this.#framesDone) return Promise.resolve();
		return new Promise((resolve) => {
			const done = () => {
				clearTimeout(timer);
				resolve();
			};
			const timer = setTimeout(done, timeoutMs);
			this.#framesWaiters.push(done);
		});
	}

	boardURL(path: string): URL {
		return new URL(path.split("/").map(encodeURIComponent).join("/"), this.#base);
	}

	/** The paths of the boards that show a live frame now. */
	liveBoards(): string[] {
		return [...this.#boards.values()].filter((b) => b.frame).map((b) => b.path);
	}

	destroy(): void {
		this.#clearFrameTimer();
		this.#resize.disconnect();
		for (const b of this.#boards.values()) this.#unmark(b);
		for (const off of this.#offHost.splice(0)) off();
		this.#host.ownerDocument.defaultView?.removeEventListener("message", this.#onBoardMessage);
		this.#host.ownerDocument.defaultView?.removeEventListener("keydown", this.#onBodyKey);
		this.#endPlay();
		this.#root.replaceChildren();
	}

	#setState(state: CanvasState, message = ""): void {
		this.#host.setAttribute("data-state", state);
		this.#host.setAttribute("aria-busy", String(state === "loading"));
		this.#status.textContent = message;
		if (state === "error") this.#status.setAttribute("role", "alert");
		else this.#status.removeAttribute("role");
		if (state === "loading") return;
		// No frames come for a canvas that did not load.
		if (state !== "ready") {
			this.#firstFrames = new Set();
			this.#checkFrames();
		}
		const pending = this.#pendingPlay;
		this.#pendingPlay = null;
		if (pending) this.#playAt(pending.board, true, false);
	}

	#loadPins(): Promise<Pins> {
		this.#chunk ??= import("./pins").then(
			(m) =>
				new m.Pins(this.#host, this.#bridge as CanvasHost, {
					camera: () => this.#camera,
					doc: () => this.#docOf(),
				}),
		);
		return this.#chunk;
	}

	#hostPlay(board: string | undefined): void {
		if (this.state === "loading") this.#pendingPlay = { board };
		else this.#playAt(board, true, false);
	}

	/**
	 * Shows a board in Play. A board that the host asked for and that is not on the canvas sends
	 * canvas.close, so that the host clears its address.
	 */
	#playAt(path: string | undefined, fromHost: boolean, fresh: boolean): void {
		let doc = this.#docOf();
		const p = path ?? boardOrder(doc)[0];
		// A board of another page shows that page first.
		if (p !== undefined && !doc.boards[p]) {
			const page = (this.#doc.boards[p] as BoardSpec | undefined)?.page ?? firstPage(this.#doc);
			if (page !== this.#page) {
				this.#page = page;
				this.#render();
				doc = this.#docOf();
			}
		}
		const b = p === undefined ? undefined : this.#boards.get(p);
		if (!b || this.state !== "ready") {
			if (!fromHost) return;
			if (this.#play) this.stop();
			else this.#bridge?.emit("canvas.close", undefined);
			return;
		}
		const starting = !this.#play;
		if (this.#play?.path !== b.path || fresh) this.#showInStage(b, this.boardURL(b.path).href);
		const order = boardOrder(doc);
		const i = order.indexOf(b.path);
		const title = b.spec.title || b.path;
		this.#playTitle.textContent = title;
		this.#playTitle.title = title;
		this.#markInteractive(b);
		this.#playCount.value = `${i + 1} of ${order.length}`;
		this.#prev.disabled = i <= 0;
		this.#next.disabled = i >= order.length - 1;
		if (starting) {
			this.#layer.hidden = false;
			this.#syncFrames();
			this.#placePlay();
		}
		const active = this.#root.activeElement;
		if (!active || !this.#layer.contains(active)) this.#layer.focus({ preventScroll: true });
		this.#bridge?.emit("canvas.open", { board: b.path });
	}

	/** The host page gives the focus to the window, and then a key goes to the body. In Play, the layer takes that key and the focus. */
	readonly #onBodyKey = (e: KeyboardEvent): void => {
		if (!this.#play || e.target !== this.#host.ownerDocument.body) return;
		this.#layer.focus({ preventScroll: true });
		if (!this.#layer.dispatchEvent(new KeyboardEvent("keydown", e))) e.preventDefault();
	};

	/** Puts a new frame with the URL in the stage, at the size of the board, and removes the old one. */
	#showInStage(b: BoardView, src: string): void {
		const f = this.#frame(b.spec, src);
		f.classList.add("ld");
		this.#stage.classList.add("ld");
		f.addEventListener(
			"load",
			() => {
				f.classList.remove("ld");
				if (this.#play?.frame === f) this.#stage.classList.remove("ld");
			},
			{ once: true },
		);
		this.#play?.frame.remove();
		this.#play = { path: b.path, frame: f };
		this.#stage.append(f);
		this.#placePlay();
	}

	/** Hides the Play layer. Returns false when Play was not on. */
	#endPlay(): boolean {
		if (!this.#play) return false;
		this.#play.frame.remove();
		this.#play = null;
		this.#stage.classList.remove("ld");
		this.#layer.hidden = true;
		return true;
	}

	/** Scales and centers the frame of Play in the stage. */
	#placePlay(): void {
		const p = this.#play;
		const spec = p && (this.#doc.boards[p.path] as BoardSpec | undefined);
		if (!p || !spec) return;
		const r = this.#stage.getBoundingClientRect();
		if (r.width === 0 || r.height === 0) return;
		if (spec.expand === "fill") {
			// A board that fills the stage has no scale and no margin.
			p.frame.style.left = "0";
			p.frame.style.top = "0";
			p.frame.style.transform = "";
			p.frame.style.width = `${r.width}px`;
			p.frame.style.height = `${r.height}px`;
			return;
		}
		const s = playScale(spec, { w: r.width, h: r.height }, PLAY_PAD);
		p.frame.style.left = `${(r.width - spec.w * s) / 2}px`;
		p.frame.style.top = `${(r.height - spec.h * s) / 2}px`;
		p.frame.style.transform = `scale(${s})`;
	}

	#frame(spec: BoardSpec, src: string): HTMLIFrameElement {
		const f = this.#host.ownerDocument.createElement("iframe");
		f.setAttribute("sandbox", "allow-scripts");
		f.setAttribute("referrerpolicy", "no-referrer");
		f.title = spec.title || "Board";
		if (spec.expand === "fill") {
			f.width = "100%";
			f.height = "100%";
		} else {
			f.width = String(spec.w);
			f.height = String(spec.h);
		}
		// The src goes before the frame is in the document, so the load adds no history entry.
		f.src = src;
		return f;
	}

	/** The board and the frame of a window that posted a message: a frame of a board, or the stage in Play. */
	#frameAt(source: MessageEventSource | null): { b: BoardView; frame: HTMLIFrameElement } | null {
		if (source === null) return null;
		for (const b of this.#boards.values()) {
			for (const f of [b.frame, b.pending])
				if (f && f.contentWindow === source) return { b, frame: f };
		}
		const p = this.#play;
		const b = p && this.#boards.get(p.path);
		return p && b && p.frame.contentWindow === source ? { b, frame: p.frame } : null;
	}

	/**
	 * The events that board.js posts from the frame of a board, in the canvas or in Play. The
	 * Play events (canvas.close, canvas.step and canvas.link) come from the stage. The live
	 * events come from any board frame: page.live marks it, page.patched goes to the host with
	 * the board, and page.remount makes a new frame for that board only.
	 */
	readonly #onBoardMessage = (e: MessageEvent): void => {
		const m = e.data as { v?: unknown; type?: unknown; name?: unknown; data?: unknown } | null;
		if (m?.v !== PROTOCOL || m.type !== "event") return;
		const data = m.data as { by?: unknown; href?: unknown; changes?: unknown } | undefined;
		const p = this.#play;
		const inPlay = !!p && e.source === p.frame.contentWindow;
		if (inPlay) {
			// In comment mode, Escape ends the mode first, and Play stays.
			if (m.name === "canvas.close")
				this.#comment ? this.#bridge?.emit("comment.key", { key: "Escape" }) : this.stop();
			else if (m.name === "canvas.step" && (data?.by === 1 || data?.by === -1)) this.step(data.by);
		}
		const at = this.#frameAt(e.source);
		if (m.name === "canvas.link" && typeof data?.href === "string") {
			if (at || inPlay) this.#link(data.href);
			return;
		}
		if (!at) return;
		const { b, frame } = at;
		// A board in Play sends the keys of comment mode to the host through the viewer.
		if (m.name === "comment.key") {
			this.#bridge?.emit("comment.key", data as { key: "c" | "Escape" });
			return;
		}
		if (`${m.name}`.startsWith("comment."))
			return void this.#chunk?.then((p) => p.board(m.name as string, m.data, b.path));
		if (m.name === "page.live") {
			this.#live.add(frame);
			// A change came while this frame loaded: it reads the file as it is now.
			if (b.stale) {
				b.stale = false;
				this.#send(frame, b.path);
			}
			return;
		}
		if (m.name === "page.patched") {
			const changes = Array.isArray(data?.changes) ? (data.changes as Change[]) : [];
			if (changes.length > 0) this.#changed(b, changes);
			return;
		}
		if (m.name === "page.remount") {
			if (p && p.path === b.path) this.#showInStage(b, this.boardURL(b.path).href);
			else this.#remount(b);
			this.#changed(b, []);
		}
	};

	/**
	 * A board changed: the Updated mark shows on its label, and the host gets page.patched with
	 * the board. The first change names the board, so that the pill of the host does.
	 */
	#changed(b: BoardView, changes: Change[]): void {
		b.changes = changes;
		b.mark.hidden = false;
		if (b.markTimer !== null) clearTimeout(b.markTimer);
		b.markTimer = setTimeout(() => this.#unmark(b), MARK_MS);
		this.#bridge?.emit("page.patched", {
			board: b.path,
			changes: [{ kind: "board", label: b.spec.title || b.path, target: b.path }, ...changes],
		});
	}

	#unmark(b: BoardView): void {
		if (b.markTimer !== null) clearTimeout(b.markTimer);
		b.markTimer = null;
		b.mark.hidden = true;
	}

	/**
	 * Shows a board that changed, from the Show button of the pill: the camera centers it as the
	 * Tab focus does, the board gets a ring, and its frame shows the first change of the patch.
	 */
	#jump(board: string): void {
		const b = this.#boards.get(board);
		if (!b) return;
		this.#unmark(b);
		this.#measure();
		if (this.#view.w > 0 && this.#view.h > 0)
			this.#setCamera(centerOn(this.#camera, b.spec, this.#view));
		const style = b.el.style;
		style.outline = "2px solid var(--t-primary)";
		style.outlineOffset = "3px";
		setTimeout(() => {
			style.outline = "";
			style.outlineOffset = "";
		}, RING_MS);
		const frame = this.#play?.path === board ? this.#play.frame : b.frame;
		const target = b.changes.find((c) => c.target !== "")?.target;
		if (frame && target)
			frame.contentWindow?.postMessage(
				{ v: PROTOCOL, type: "event", name: "live.jump", data: { target } },
				"*",
			);
	}

	/**
	 * A link in a board: `/` ends Play and fits the canvas, a board moves Play to it, another
	 * file of the bundle shows in the stage, and a link to another site goes to the host.
	 */
	#link(href: string): void {
		if (href === "/") {
			this.stop();
			this.fit();
			return;
		}
		const board = boardOfUrl(this.#doc, href, this.#base);
		if (board) {
			this.play(board);
			return;
		}
		if (isWebLink(href)) {
			this.#bridge?.emit("canvas.link", { href });
			return;
		}
		const b = this.#play && this.#boards.get(this.#play.path);
		let url: URL;
		try {
			url = new URL(href);
		} catch {
			return;
		}
		if (b && url.href.startsWith(new URL("./", this.#base).href)) this.#showInStage(b, url.href);
	}

	/** Opens a link card in a new tab, or asks the host when the popup is refused. */
	#openLink(href: string): void {
		if (!isWebLink(href)) return;
		if (!window.open(href, "_blank", "noopener")) this.#bridge?.emit("canvas.link", { href });
	}

	#checkFrames(): void {
		if (this.#framesDone || !this.#firstFrames || this.#firstFrames.size > 0) return;
		this.#framesDone = true;
		for (const done of this.#framesWaiters.splice(0)) done();
	}

	#frameGone(f: HTMLIFrameElement): void {
		this.#firstFrames?.delete(f);
		this.#checkFrames();
	}

	#measure(): void {
		const r = this.#vp.getBoundingClientRect();
		// A hidden host has no size. Keep the last view, so that the camera stays.
		if (r.width === 0 || r.height === 0) return;
		if (this.#notesStale && this.#boards.size > 0) this.#readNotes();
		if (r.width === this.#view.w && r.height === this.#view.h) return;
		this.#view = { w: r.width, h: r.height };
		if (this.#fitted && this.#boards.size > 0) this.fit();
		else this.#scheduleFrames();
	}

	#setCamera(c: Camera, now = false): void {
		if (!now) this.#fitted = false;
		this.#camera = c;
		this.#surface.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.zoom})`;
		this.#surface.style.setProperty("--inv", String(1 / c.zoom));
		this.#vp.style.backgroundPosition = `${c.x}px ${c.y}px`;
		this.#readout.value = `${Math.round(c.zoom * 100)}%`;
		this.#placeLabels(c.zoom);
		if (now) this.#syncFrames();
		else this.#scheduleFrames();
	}

	/** Reads the area of each note. The scale is a transform, so offsets are world pixels. */
	#readNotes(): void {
		this.#notes = this.#noteViews.map(({ el, spec }) =>
			el.offsetWidth > 0
				? { x: spec.x, y: spec.y, w: el.offsetWidth, h: el.offsetHeight }
				: noteRect(spec),
		);
		this.#notesStale = false;
		this.#labelZoom = 0;
		this.#placeLabels(this.#camera.zoom);
	}

	/** Hides each label that meets a note or another board. A pan keeps the zoom and costs nothing. */
	#placeLabels(zoom: number): void {
		if (zoom === this.#labelZoom) return;
		this.#labelZoom = zoom;
		const hide = hiddenLabels(this.#docOf(), zoom, this.#notesStale ? undefined : this.#notes);
		for (const [path, label] of this.#labels) {
			label.hidden = hide.has(path);
			this.#boards.get(path)?.play.classList.toggle("hd", label.hidden);
		}
	}

	#scheduleFrames(): void {
		this.#clearFrameTimer();
		this.#frameTimer = setTimeout(() => this.#syncFrames(), FRAME_DELAY_MS);
	}

	#clearFrameTimer(): void {
		if (this.#frameTimer !== null) clearTimeout(this.#frameTimer);
		this.#frameTimer = null;
	}

	/**
	 * Mounts a frame on each visible board that is wide enough, up to the limit, nearest the
	 * middle first. During Play no board shows a frame.
	 */
	#syncFrames(): void {
		this.#clearFrameTimer();
		const c = this.#camera;
		const mid = { x: this.#view.w / 2, y: this.#view.h / 2 };
		const dist = (p: string) => {
			const r = toScreen(c, this.#doc.boards[p] as BoardSpec);
			return Math.hypot(r.x + r.w / 2 - mid.x, r.y + r.h / 2 - mid.y);
		};
		const live = new Set(
			this.#play
				? []
				: visibleBoards(this.#docOf(), c, this.#view)
						.filter((p) => (this.#doc.boards[p] as BoardSpec).w * c.zoom >= this.#minFrameWidth)
						.sort((a, b) => dist(a) - dist(b))
						.slice(0, this.#maxFrames),
		);
		const added = new Set<HTMLIFrameElement>();
		for (const b of this.#boards.values()) {
			if (live.has(b.path) && !b.frame && !b.placeholder) {
				const f = this.#frame(b.spec, this.boardURL(b.path).href);
				f.tabIndex = -1;
				f.classList.add("ld");
				b.el.classList.add("ld");
				f.addEventListener(
					"load",
					() => {
						f.classList.remove("ld");
						if (b.frame === f) b.el.classList.remove("ld");
						this.#frameGone(f);
					},
					{ once: true },
				);
				b.el.insertBefore(f, b.el.lastChild);
				b.frame = f;
				added.add(f);
			} else if (!live.has(b.path) && (b.frame || b.pending)) {
				const f = b.frame;
				f?.remove();
				b.pending?.remove();
				b.frame = null;
				b.pending = null;
				b.stale = false;
				b.el.classList.remove("ld");
				if (f) this.#frameGone(f);
			}
		}
		if (this.#firstFrames === null && this.state === "ready") {
			this.#firstFrames = added;
			this.#checkFrames();
		}
	}

	#point(e: { clientX: number; clientY: number }) {
		const r = this.#vp.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	}

	#boardOf(target: EventTarget | null): string | null {
		const b = target instanceof Element ? target.closest<HTMLElement>("[data-board]") : null;
		return b?.dataset.board ?? null;
	}

	#listen(): void {
		const vp = this.#vp;
		vp.addEventListener(
			"wheel",
			(e) => {
				e.preventDefault();
				// A pinch in Safari sends gesture events and Ctrl wheel events. The gesture wins.
				if (this.#gesture && (e.ctrlKey || e.metaKey)) return;
				const a = wheelAction(e, this.#view.h);
				if ("zoom" in a) this.zoomBy(a.zoom, this.#point(e));
				else this.panBy(a.dx, a.dy);
			},
			{ passive: false },
		);
		vp.addEventListener("gesturestart", (e) => {
			e.preventDefault();
			this.#gesture = { scale: 1, at: this.#point(e as WebKitGestureEvent) };
		});
		vp.addEventListener("gesturechange", (e) => {
			const g = this.#gesture;
			const scale = (e as WebKitGestureEvent).scale;
			if (!g || !(scale > 0)) return;
			e.preventDefault();
			this.zoomBy(scale / g.scale, g.at);
			g.scale = scale;
		});
		vp.addEventListener("gestureend", () => {
			this.#gesture = null;
		});
		// The page does not zoom during Play.
		const layer = this.#layer;
		layer.addEventListener(
			"wheel",
			(e) => {
				if (e.ctrlKey || e.metaKey) e.preventDefault();
			},
			{ passive: false },
		);
		layer.addEventListener("gesturestart", (e) => e.preventDefault());
		layer.addEventListener("keydown", (e) => this.#playKey(e));
		vp.addEventListener("pointerdown", (e) => {
			if (e.button !== 0) return;
			this.#drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
		});
		vp.addEventListener("pointermove", (e) => {
			const d = this.#drag;
			if (!d || d.id !== e.pointerId) return;
			const dx = e.clientX - d.x;
			const dy = e.clientY - d.y;
			// The capture starts after a real move, so that a double-click still finds its board.
			if (!d.moved && Math.hypot(dx, dy) < 3) return;
			if (!d.moved) {
				d.moved = true;
				vp.setPointerCapture(e.pointerId);
				vp.classList.add("drag");
			}
			d.x = e.clientX;
			d.y = e.clientY;
			this.panBy(dx, dy);
		});
		const end = (e: PointerEvent) => {
			if (this.#drag?.id !== e.pointerId) return;
			this.#drag = null;
			vp.classList.remove("drag");
			if (vp.hasPointerCapture(e.pointerId)) vp.releasePointerCapture(e.pointerId);
		};
		vp.addEventListener("pointerup", end);
		vp.addEventListener("pointercancel", end);
		vp.addEventListener("dblclick", (e) => {
			const path = this.#boardOf(e.target);
			if (path) this.play(path);
		});
		vp.addEventListener("keydown", (e) => this.#key(e));
		vp.addEventListener("focusin", (e) => {
			// Focus scrolls a box with overflow hidden. The camera moves the surface instead.
			vp.scrollLeft = vp.scrollTop = 0;
			const path = this.#boardOf(e.target);
			if (!path) return;
			// The focus can come before the ResizeObserver, for example right after a hidden host shows.
			this.#measure();
			if (this.#view.w === 0 || this.#view.h === 0) return;
			const r = toScreen(this.#camera, this.#doc.boards[path] as BoardSpec);
			const inView = r.x >= 0 && r.y >= 0 && r.x + r.w <= this.#view.w && r.y + r.h <= this.#view.h;
			if (!inView)
				this.#setCamera(centerOn(this.#camera, this.#doc.boards[path] as BoardSpec, this.#view));
		});
	}

	#key(e: KeyboardEvent): void {
		const step = e.shiftKey ? KEY_PAN * 5 : KEY_PAN;
		const path = this.#boardOf(e.target);
		let done = true;
		if (e.key === "Enter" && path) this.play(path);
		else if (e.key === "!" || (e.code === "Digit1" && e.shiftKey)) this.fit();
		else if (e.key === "+" || e.key === "=") this.zoomBy(ZOOM_STEP);
		else if (e.key === "-" || e.key === "_") this.zoomBy(1 / ZOOM_STEP);
		else if (e.key === "ArrowLeft") this.panBy(step, 0);
		else if (e.key === "ArrowRight") this.panBy(-step, 0);
		else if (e.key === "ArrowUp") this.panBy(0, step);
		else if (e.key === "ArrowDown") this.panBy(0, -step);
		else if (e.key === "c" && !e.ctrlKey && !e.metaKey && !e.altKey)
			this.#bridge?.emit("comment.key", { key: "c" });
		else done = false;
		if (done) e.preventDefault();
	}

	/** The keys of Play. A key in the frame of a board does not come here: board.js posts it. */
	#playKey(e: KeyboardEvent): void {
		if (e.key === "Escape") this.stop();
		else if (e.key === "ArrowLeft") this.step(-1);
		else if (e.key === "ArrowRight") this.step(1);
		else return;
		e.preventDefault();
	}
}

function el(doc: Document, tag: string, cls: string): HTMLElement {
	const e = doc.createElement(tag);
	e.className = cls;
	return e;
}

/** The Interactive tag: the play icon and its text. */
function interactiveTag(doc: Document): HTMLElement {
	const t = el(doc, "span", "it");
	t.insertAdjacentHTML("afterbegin", PLAY);
	t.append("Interactive");
	return t;
}

function button(
	doc: Document,
	text: string,
	label: string,
	fn: () => void,
	cls = "",
): HTMLButtonElement {
	const b = doc.createElement("button");
	b.type = "button";
	b.textContent = text;
	b.className = cls;
	b.setAttribute("aria-label", label);
	b.title = label;
	b.addEventListener("click", fn);
	return b;
}

/** True for a link to another site: the host page opens it in a new tab. */
const isWebLink = (href: string): boolean => /^https?:/i.test(href);

// The page canvas.html has this attribute on <html>. A test that imports the class does not.
// With ?print=1 the page shows the print view instead of the canvas.
if (typeof document !== "undefined" && document.documentElement.hasAttribute("data-trebi-canvas")) {
	const root = document.getElementById("canvas");
	if (root) {
		if (new URL(document.baseURI).searchParams.get("print") === "1") {
			void import("./print").then((m) => m.printCanvas(root, new URL(document.baseURI)));
		} else {
			const viewer = new CanvasViewer(root, { host: window.trebi ?? null });
			window.trebi?.on("files.changed", (d) => void viewer.apply(d.paths));
			void viewer.load().then(async () => {
				if (viewer.title) document.title = viewer.title;
				await viewer.framesLoaded();
				window.trebi?.ready();
			});
		}
	}
}
