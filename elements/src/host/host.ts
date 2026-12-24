import {
	type Anchor,
	type AnchorReport,
	type Change,
	type CommentRecord,
	type DOMSnapshot,
	type ErrorFrame,
	type EventFrame,
	type Pin,
	PROTOCOL,
	type ReadyFrame,
	type RequestFrame,
	type ResponseFrame,
	type ScrollAnchor,
} from "../runtime/protocol";
import {
	add as addComment,
	anchorLabel,
	type CommentsConfig,
	threads as commentThreads,
	deliveryLine,
	edit as editComment,
	list as listComments,
	pins as pinsOf,
	remove as removeComment,
	resolve as resolveThread,
	anchored as sendAnchored,
	submit as submitComments,
	type Tab,
	tabCounts,
} from "./comments";
import { type ExportConfig, menuRows, type Row, runExport, safeName } from "./export";
import {
	type AgentSession,
	readLink,
	type SessionConfig,
	type SessionLink,
	sessionChip,
} from "./sessionChip";
import type { PopoverState, Share, ShareConfig } from "./share";
import { applyState, type HostState, type StateView } from "./state";
import type { Composer, TrayState } from "./tray";
import type { Picker, PickerConfig, Timeline } from "./versions";

/** The config that the server puts at the marker of host.html. */
interface HostConfig {
	v: number;
	page: string;
	cap: string;
	bridge?: string;
	ready?: ReadyFrame;
	title: string;
	type: string;
	frames: boolean;
	popups: boolean;
	reload?: string;
	state?: HostState;
	n?: number;
	of?: number;
	icon?: string;
	export?: ExportConfig;
	share?: ShareConfig;
	session?: SessionConfig;
	comments?: CommentsConfig;
	switch?: string;
	timeline?: Timeline;
	follow?: boolean;
	version_url?: string;
	latest_url?: string;
	snapshot?: string;
}

type Frame = Record<string, unknown> & { type: string };
type Load = "wait" | "loaded" | "hello" | "done";
type Signal = "load" | "hello" | "ready" | "timeout";

const MAX_DOWNLOAD = 64 * 1024 * 1024;
const HELLO_TIMEOUT_MS = 10_000;
/** How long the host waits for the copy of the DOM of a page. Then the comment has no snapshot. */
const SNAPSHOT_WAIT_MS = 2000;

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null;
}

const configEl = document.getElementById("trebi-host");
if (!configEl) throw new Error("host.html has no #trebi-host config");
const cfg = JSON.parse(configEl.textContent ?? "{}") as HostConfig;

const shell = document.getElementById("shell") as HTMLDivElement;
const progress = document.getElementById("progress") as HTMLDivElement;
const banner = document.getElementById("banner") as HTMLDivElement;
const confirmEl = document.getElementById("confirm") as HTMLDialogElement;
const confirmText = document.getElementById("confirm-text") as HTMLParagraphElement;
const confirmOnce = document.getElementById("confirm-once") as HTMLButtonElement;
const play = document.getElementById("play") as HTMLButtonElement;
const updated = document.getElementById("updated") as HTMLDivElement;
const updatedText = document.getElementById("updated-text") as HTMLSpanElement;
const updatedShow = document.getElementById("updated-show") as HTMLButtonElement;
const updatedClose = document.getElementById("updated-close") as HTMLButtonElement;
let frame = document.getElementById("page") as HTMLIFrameElement;
const commentBtn = document.getElementById("comment") as HTMLButtonElement;
const tray = document.getElementById("tray") as HTMLElement;
const commentHint = document.getElementById("comment-hint") as HTMLElement;
const cropDialog = document.getElementById("crop-view") as HTMLDialogElement;
const cropImg = document.getElementById("crop-view-img") as HTMLImageElement;
if (cfg.comments) commentBtn.hidden = false;

/** Comment mode: the frame takes picks and the tray shows the review. On, each new frame gets the mode and the pins after its load. */
let commentOn = false;
let commentPins: Pin[] = [];

/** The answer of the frame to comment.snapshot. A page with scripts sends a copy of its DOM for the crop of a comment. */
let snapshotWaiter: ((s: DOMSnapshot | undefined) => void) | null = null;

/** Asks the frame for a copy of its DOM, and waits for it at most SNAPSHOT_WAIT_MS. */
function askSnapshot(): Promise<DOMSnapshot | undefined> {
	return new Promise((resolve) => {
		snapshotWaiter = resolve;
		post(event("comment.snapshot"));
		setTimeout(() => {
			if (snapshotWaiter !== resolve) return;
			snapshotWaiter = null;
			resolve(undefined);
		}, SNAPSHOT_WAIT_MS);
	});
}

/** Shows a crop of a comment at its full size in the dialog of the host. */
function showCrop(src: string, alt: string): void {
	cropImg.src = src;
	cropImg.alt = alt;
	cropDialog.showModal();
}

// Escape closes the dialog. A click on the backdrop closes it too.
cropDialog.addEventListener("click", (ev) => {
	if (ev.target === cropDialog) cropDialog.close();
});

const canvas = cfg.type === "canvas";
if (canvas) play.hidden = false;

/** The state of the artifact: a draft becomes live at its first change, and never goes back. A page with a timeline takes its state from the timeline. */
let state: HostState = cfg.state === "live" || cfg.state === "waiting" ? cfg.state : "saved";
function view(): StateView {
	return {
		state,
		title: cfg.title,
		n: cfg.n ?? 0,
		of: cfg.of ?? 0,
		icon: cfg.icon,
		timeline: !!cfg.timeline,
	};
}
if (cfg.title) {
	const title = document.getElementById("title");
	if (title) title.textContent = cfg.title;
}
applyState(document, view());

const sandbox = ["allow-scripts"];
if (cfg.popups) sandbox.push("allow-popups", "allow-popups-to-escape-sandbox");
frame.setAttribute("sandbox", sandbox.join(" "));
play.disabled = true;

function post(data: unknown): void {
	frame.contentWindow?.postMessage(data, "*");
}

function event(name: string, data?: unknown): EventFrame {
	return { v: PROTOCOL, type: "event", name, data };
}

function errorFrame(
	id: string,
	code: string,
	message: string,
	details?: Record<string, unknown>,
): ErrorFrame {
	return {
		v: PROTOCOL,
		type: "error",
		id,
		error: details ? { code, message, details } : { code, message },
	};
}

let bannerTimer: ReturnType<typeof setTimeout> | null = null;
function showBanner(text: string): void {
	banner.textContent = text;
	banner.hidden = false;
	if (bannerTimer !== null) clearTimeout(bannerTimer);
	bannerTimer = setTimeout(() => {
		banner.hidden = true;
		bannerTimer = null;
	}, HELLO_TIMEOUT_MS);
}

// The plain hash of the address, without the leading #; any other hash is ignored.
function plainHash(hash: string): string | undefined {
	const clean = hash.startsWith("#") ? hash.slice(1) : hash;
	return /^[A-Za-z0-9_.-]{1,128}$/.test(clean) ? clean : undefined;
}

/** A page with a timeline that does not follow the newest state: a fixed view of one version. */
const fixed = !!cfg.timeline && !cfg.follow;

/** The src of the page frame: the content link plus the theme and the hash of the host page. A fixed page gets no live script. The comment flag makes the content link add the picker script. */
function pageSrc(): string {
	const u = new URL(cfg.page, location.href);
	const dark = matchMedia("(prefers-color-scheme: dark)").matches;
	u.searchParams.set("theme", dark ? "dark" : "light");
	if (cfg.reload && !fixed) u.searchParams.set("live", "1");
	if (cfg.comments) u.searchParams.set("comment", "1");
	const hash = plainHash(location.hash);
	if (hash !== undefined) u.hash = hash;
	return u.href;
}

/** The last scroll position that the page sent. A new frame gets it after its load. */
let lastScroll: { x: number; y: number; anchor?: ScrollAnchor } | null = null;

/** The page said page.live: it patches itself, so the host sends it files.changed. */
let liveReady = false;
/** A change came before the page could patch it: the next frame loads the new files. */
let dirty = false;

/** Reads the paths of an SSE data line of the change stream. */
function changedPaths(data: string): string[] {
	try {
		const parsed: unknown = JSON.parse(data);
		const paths = (parsed as { paths?: unknown } | null)?.paths;
		if (!Array.isArray(paths)) return [];
		return paths.filter((p): p is string => typeof p === "string");
	} catch {
		return [];
	}
}

function theme(): void {
	const dark = matchMedia("(prefers-color-scheme: dark)").matches;
	post(event("theme", { mode: dark ? "dark" : "light" }));
}

// The loading state of the page frame. wait: no sign yet. loaded: the frame fired load
// with no hello. hello: the page has a runtime. done: the page is drawn, or the wait ended.
let loading: Load = "wait";
let loadTimer: ReturnType<typeof setTimeout> | null = null;

function loadStep(state: Load, signal: Signal): { state: Load; after: number } {
	if (state === "done" || signal === "ready") return { state: "done", after: 0 };
	if (signal === "timeout") return { state: state === "wait" ? "wait" : "done", after: 0 };
	if (signal === "hello")
		return state === "loaded"
			? { state: "hello", after: HELLO_TIMEOUT_MS }
			: { state: "hello", after: 0 };
	if (signal === "load") {
		if (state === "wait") return { state: "loaded", after: 500 };
		if (state === "hello") return { state: "hello", after: HELLO_TIMEOUT_MS };
	}
	return { state, after: 0 };
}

function loadSignal(signal: Signal): void {
	if (loading === "done") return;
	const next = loadStep(loading, signal);
	loading = next.state;
	if (next.after > 0 || loading === "done") {
		if (loadTimer !== null) clearTimeout(loadTimer);
		loadTimer = null;
	}
	if (next.after > 0) {
		loadTimer = setTimeout(() => {
			loadTimer = null;
			loadSignal("timeout");
		}, next.after);
	}
	if (loading !== "done") return;
	progress.hidden = true;
	shell.setAttribute("aria-busy", "false");
	// A page that cannot patch loads again with the change that came while it loaded.
	if (dirty && !liveReady) {
		dirty = false;
		mountFrame();
	}
}

/** The scroll.restore that a new frame gets after its load: the last position, and an anchor when there is one. */
function restoreEvent(anchor?: ScrollAnchor): ReturnType<typeof event> {
	const at = lastScroll ?? { x: 0, y: 0 };
	return anchor
		? event("scroll.restore", { x: at.x, y: at.y, anchor })
		: event("scroll.restore", { x: at.x, y: at.y });
}

/** What a new frame brings: no ready of the page yet, no live patch, and the wait for its load. */
function frameLoading(): void {
	readyPromise = null;
	readyNow = false;
	play.disabled = true;
	liveReady = false;
	dirty = false;
	loading = "wait";
	if (loadTimer !== null) clearTimeout(loadTimer);
	loadTimer = null;
	shell.setAttribute("aria-busy", "true");
}

let staleFrame: HTMLIFrameElement | null = null;

/** What a new frame gets after its load: the scroll to restore, then the comment mode and the pins when the mode is on, then the pin that the address named. */
function frameReady(anchor?: ScrollAnchor): void {
	loadSignal("load");
	if (lastScroll || anchor) post(restoreEvent(anchor));
	if (!commentOn) return;
	post(event("comment.mode", { on: true }));
	if (commentPins.length > 0) post(event("comment.pins", { pins: commentPins }));
	if (pendingFocus) {
		const id = pendingFocus;
		pendingFocus = null;
		showPin(id);
	}
}

/** Makes a new frame, so a reload adds no entry to the history. */
function mountFrame(anchor?: ScrollAnchor): void {
	staleFrame?.remove();
	staleFrame = null;
	const fresh = frame.cloneNode(false) as HTMLIFrameElement;
	fresh.addEventListener("load", () => frameReady(anchor));
	fresh.src = pageSrc();
	frame.replaceWith(fresh);
	frame = fresh;
	frameLoading();
	progress.hidden = false;
}

/** A remount that keeps the old frame on screen until the new one loads: no flash of the spinner. */
function swapFrame(anchor?: ScrollAnchor): void {
	staleFrame?.remove();
	const fresh = frame.cloneNode(false) as HTMLIFrameElement;
	fresh.addEventListener("load", () => {
		frameReady(anchor);
		staleFrame?.remove();
		staleFrame = null;
	});
	const old = frame;
	old.removeAttribute("id");
	old.className = "stale";
	staleFrame = old;
	fresh.src = pageSrc();
	old.after(fresh);
	frame = fresh;
	frameLoading();
}

let readyPromise: Promise<ReadyFrame> | null = null;
let readyNow = false;

function fetchReady(hello: Frame): Promise<ReadyFrame> {
	if (!cfg.bridge) return Promise.reject(new Error("the page has no bridge"));
	readyPromise ??= fetch(cfg.bridge, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ cap: cfg.cap, hello }),
	})
		.then(async (res) => {
			const body = await res.json().catch(() => null);
			if (!res.ok || !isRecord(body) || body.type !== "ready") {
				throw new Error(errorText(res.status, body));
			}
			return body as unknown as ReadyFrame;
		})
		.catch((err: unknown) => {
			readyPromise = null;
			throw err;
		});
	return readyPromise;
}

async function onHello(f: Frame): Promise<void> {
	loadSignal("hello");
	try {
		let ready: ReadyFrame;
		if (cfg.ready) ready = cfg.ready;
		else if (cfg.bridge) ready = await fetchReady(f);
		else return;
		post(ready);
		theme();
		if (canvas) {
			readyNow = true;
			play.disabled = false;
			fromAddress();
		}
	} catch (err) {
		showBanner(err instanceof Error ? err.message : String(err));
	}
}

const cancelled = new Set<string>();

function errorText(status: number, body: unknown): string {
	const e = isRecord(body) && isRecord(body.error) ? body.error : {};
	return typeof e.message === "string" && e.message !== ""
		? e.message
		: `the bridge answered ${status}`;
}

function errorFromBody(id: string, status: number, body: unknown): ErrorFrame {
	const e = isRecord(body) && isRecord(body.error) ? body.error : {};
	const code =
		typeof e.code === "string" && e.code !== ""
			? e.code
			: status === 401
				? "unauthorized"
				: status === 429
					? "rate_limited"
					: "unavailable";
	const details = isRecord(e.details) ? e.details : undefined;
	return errorFrame(id, code, errorText(status, body), details);
}

async function ask(text: string, onceLabel: string): Promise<boolean> {
	confirmText.textContent = text;
	confirmOnce.textContent = onceLabel;
	confirmEl.returnValue = "";
	confirmEl.showModal();
	return new Promise((resolve) => {
		confirmEl.addEventListener(
			"close",
			() => {
				resolve(confirmEl.returnValue === "once");
			},
			{ once: true },
		);
	});
}

function describeConfirm(details: Record<string, unknown>): string {
	const title = typeof details.title === "string" ? details.title : "";
	const summary = typeof details.summary === "string" ? details.summary : "";
	const display = isRecord(details.display) ? details.display : {};
	const subject = typeof display.subject === "string" ? display.subject : "";
	const operation =
		typeof details.operation_label === "string"
			? details.operation_label
			: typeof details.operation === "string"
				? details.operation
				: "";
	const parts = [title, summary, subject].filter((p) => p !== "");
	return parts.length > 0 ? parts.join("\n") : `The page wants to run ${operation}.`;
}

async function confirmCall(
	id: string,
	details: Record<string, unknown>,
): Promise<ResponseFrame | ErrorFrame> {
	const confirmId = typeof details.confirm_id === "string" ? details.confirm_id : "";
	if (confirmId === "") return errorFrame(id, "invalid", "The confirm has no id.");
	let res: Response;
	try {
		res = await fetch(`${cfg.bridge}/confirm`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ cap: cfg.cap, confirm_id: confirmId, decision: "once" }),
		});
	} catch {
		return errorFrame(id, "unavailable", "The call did not reach the host.");
	}
	const body = await res.json().catch(() => null);
	if (res.ok && isRecord(body) && body.type === "response") return body as unknown as ResponseFrame;
	if (res.ok && isRecord(body) && body.decision === "deny") {
		return errorFrame(id, "denied", "The person did not allow this change.");
	}
	return errorFromBody(id, res.status, body);
}

async function onRequest(f: RequestFrame): Promise<void> {
	const id = f.id;
	if (id === "" || typeof f.capability !== "string" || typeof f.method !== "string") return;
	if (f.capability === "downloads") {
		const answer = await save(f);
		if (!cancelled.has(id)) post(answer);
		return;
	}
	if (!cfg.bridge) {
		post(errorFrame(id, "not_allowed", "This page has no bridge."));
		return;
	}
	let res: Response;
	try {
		res = await fetch(cfg.bridge, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ cap: cfg.cap, request: f }),
		});
	} catch {
		if (!cancelled.has(id)) post(errorFrame(id, "unavailable", "The call did not reach the host."));
		return;
	}
	const body = await res.json().catch(() => null);
	if (cancelled.has(id)) return;
	if (res.status === 202) {
		const e = isRecord(body) && isRecord(body.error) ? body.error : {};
		post(
			errorFrame(
				id,
				"held",
				typeof e.message === "string" && e.message !== "" ? e.message : "The call is held.",
				isRecord(body) ? body : undefined,
			),
		);
		return;
	}
	if (
		res.status === 409 &&
		isRecord(body) &&
		isRecord(body.error) &&
		body.error.code === "confirm_required"
	) {
		const details = isRecord(body.error.details) ? body.error.details : {};
		const allowed = await ask(describeConfirm(details), "Allow once");
		if (!allowed) {
			post(errorFrame(id, "denied", "The person did not allow this change."));
			return;
		}
		const answer = await confirmCall(id, details);
		if (!cancelled.has(id)) post(answer);
		return;
	}
	if (res.ok && isRecord(body) && body.type === "response") {
		post(body as unknown as ResponseFrame);
		return;
	}
	post(errorFromBody(id, res.status, body));
}

function base64Size(b64: string): number {
	const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
	return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

function decodeBase64(b64: string): Uint8Array {
	const raw = atob(b64);
	const out = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

const saves: number[] = [];

/** Records one save. False means that the host must ask the person first. */
function takeSave(now: number): boolean {
	while (saves.length > 0 && now - (saves[0] ?? now) >= 60_000) saves.shift();
	const ok = saves.length < 3;
	saves.push(now);
	return ok;
}

async function save(f: RequestFrame): Promise<ResponseFrame | ErrorFrame> {
	const id = f.id;
	if (f.method !== "save") return errorFrame(id, "invalid", `downloads has no method ${f.method}`);
	const args = isRecord(f.args) ? f.args : {};
	const name = typeof args.name === "string" ? args.name : "download";
	const mime = typeof args.mime === "string" ? args.mime : "application/octet-stream";
	const b64 = typeof args.content_base64 === "string" ? args.content_base64 : null;
	if (b64 === null) {
		return errorFrame(id, "invalid", "content_base64 is required", {
			fields: [{ field: "content_base64", message: "is required" }],
		});
	}
	if (base64Size(b64) > MAX_DOWNLOAD) {
		return errorFrame(id, "too_large", "the file is over 64 MiB", {
			what: "download",
			limit: MAX_DOWNLOAD,
		});
	}
	const allowed =
		takeSave(Date.now()) ||
		(await ask("This page saves many files. Allow it to save another?", "Allow"));
	if (!allowed) return errorFrame(id, "denied", "The person did not allow the download.");
	let bytes: Uint8Array;
	try {
		bytes = decodeBase64(b64);
	} catch {
		return errorFrame(id, "invalid", "content_base64 is not valid");
	}
	const file = safeName(name);
	const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: mime }));
	const a = document.createElement("a");
	a.href = url;
	a.download = file;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
	return { v: PROTOCOL, type: "response", id, result: { name: file, bytes: bytes.length } };
}

function isBoardPath(board: string | null): board is string {
	if (
		typeof board !== "string" ||
		board === "" ||
		board.length > 256 ||
		board.startsWith("/") ||
		board.includes("\\")
	)
		return false;
	return board.split("/").every((p) => p !== "" && p !== "." && p !== "..");
}

function boardOfAddress(): string | null {
	return new URL(location.href).searchParams.get("board");
}

/** The board in Play. The viewer tells it with canvas.open; "PNG of this board" needs it. */
let openBoard: string | undefined;

function address(path: string | null, replace: boolean): void {
	const u = new URL(location.href);
	if (path === null) u.searchParams.delete("board");
	else u.searchParams.set("board", path);
	const next = u.pathname + u.search;
	if (replace) history.replaceState(null, "", next);
	else history.pushState(null, "", next);
}

function fromAddress(): void {
	if (!readyNow) return;
	const board = boardOfAddress();
	if (isBoardPath(board)) {
		openBoard = board;
		post(event("canvas.play", { board }));
	} else {
		openBoard = undefined;
		post(event("canvas.stop"));
	}
}

function onPageEvent(f: EventFrame): void {
	switch (f.name) {
		case "page.ready":
			loadSignal("ready");
			return;
		case "page.error": {
			const d = isRecord(f.data) ? f.data : {};
			if (typeof d.message === "string") showBanner(d.message);
			return;
		}
		case "canvas.open": {
			const board = isRecord(f.data) && typeof f.data.board === "string" ? f.data.board : "";
			const cur = boardOfAddress();
			openBoard = isBoardPath(board) ? board : undefined;
			// The arrows need the focus in the frame. A control of the tray keeps its focus.
			if (document.activeElement === document.body || document.activeElement === play) focusBoard();
			if (canvas && openBoard !== undefined && cur !== board) address(board, cur !== null);
			return;
		}
		case "canvas.close":
			openBoard = undefined;
			if (canvas && boardOfAddress() !== null) address(null, false);
			return;
		case "canvas.link": {
			// A board frame has no right to open a tab: the host page opens the link.
			const d = isRecord(f.data) ? f.data : {};
			if (typeof d.href === "string" && /^https?:/i.test(d.href))
				window.open(d.href, "_blank", "noopener");
			return;
		}
		case "page.scroll": {
			const d = isRecord(f.data) ? f.data : {};
			if (typeof d.x === "number" && typeof d.y === "number") {
				lastScroll = {
					x: d.x,
					y: d.y,
					...(isRecord(d.anchor) ? { anchor: d.anchor as unknown as ScrollAnchor } : {}),
				};
			}
			return;
		}
		case "page.live": {
			// The page can patch itself. A change that came before its baseline loads the frame once.
			if (!isRecord(f.data) || f.data.patch !== true) return;
			liveReady = true;
			if (dirty) {
				dirty = false;
				mountFrame();
			}
			return;
		}
		case "page.patched": {
			const d = isRecord(f.data) ? f.data : {};
			const changes = Array.isArray(d.changes) ? (d.changes as Change[]) : [];
			showPill(changes, typeof d.board === "string" ? d.board : undefined);
			return;
		}
		case "page.remount": {
			const d = isRecord(f.data) ? f.data : {};
			swapFrame(isRecord(d.anchor) ? (d.anchor as unknown as ScrollAnchor) : undefined);
			return;
		}
		case "comment.pick": {
			// The frame takes a click or a drag as a place for a comment. A canvas in Play sends the copy of the DOM with the pick. A page with scripts sends it when the host asks.
			const d = isRecord(f.data) ? f.data : {};
			const a = isRecord(d.anchor) ? (d.anchor as Anchor) : undefined;
			if (!a || !commentOn) return;
			const snapshot = isRecord(d.snapshot) ? (d.snapshot as unknown as DOMSnapshot) : undefined;
			const copy = d.live === true && !snapshot ? askSnapshot() : Promise.resolve(snapshot);
			void copy.then((s) => {
				if (commentOn) openComposer({ label: anchorLabel(a), anchor: a, snapshot: s });
			});
			return;
		}
		case "comment.snapshotted": {
			// The copy of the DOM of the frame. A snapshot that the page skipped adds none.
			const html = isRecord(f.data) && typeof f.data.html === "string" ? f.data.html : undefined;
			snapshotWaiter?.(
				html === undefined
					? undefined
					: { html, viewport: { w: frame.clientWidth, h: frame.clientHeight } },
			);
			snapshotWaiter = null;
			return;
		}
		case "comment.key": {
			const key = isRecord(f.data) ? f.data.key : undefined;
			if (cfg.comments && (key === "c" || key === "Escape")) commentKey(key);
			return;
		}
		case "comment.boxes": {
			// The page has these pins: a thread that it must still find opens its origin when the pin is not there.
			boxed = new Set(
				Object.keys((isRecord(f.data) && isRecord(f.data.boxes) ? f.data.boxes : {}) as object),
			);
			return;
		}
		case "comment.anchored": {
			// The page measured the anchors of its pins. The daemon keeps the first report of a row.
			void anchored(
				isRecord(f.data) && Array.isArray(f.data.reports) ? (f.data.reports as AnchorReport[]) : [],
			);
			return;
		}
		case "comment.focus": {
			// A pin or a mark names a thread: its tab opens and its card comes into view.
			const id = isRecord(f.data) && typeof f.data.comment === "string" ? f.data.comment : "";
			const t = threadsOf().find((x) => x.root.id === id);
			if (t && commentOn) {
				tab = t.tab;
				focusId = id;
				void renderTray();
			}
			return;
		}
	}
}

let pillTimer: ReturnType<typeof setTimeout> | null = null;
let pillTargets: string[] = [];
let pillBoard: string | undefined;
let pillAt = 0;

/**
 * The pill of a patch: what changed, a Show button that goes through the changes, and a close
 * button. The pill of a board of a canvas names the board: its first change, of kind board,
 * holds the title, and Show goes to the board.
 */
function showPill(changes: Change[], board?: string): void {
	const named = board === undefined ? changes : changes.filter((c) => c.kind === "board");
	const labels = [...new Set(named.map((c) => c.label).filter((l) => l !== ""))];
	if (labels.length === 0) return;
	const shown = labels.slice(0, 2).join(", ");
	updatedText.textContent =
		labels.length > 2 ? `Updated · ${shown} +${labels.length - 2}` : `Updated · ${shown}`;
	pillTargets = changes.map((c) => c.target).filter((t) => t !== "");
	pillBoard = board;
	pillAt = 0;
	updated.hidden = false;
	armPill();
}

/** The pill stays 8 s, longer while it has the pointer or the focus. */
function armPill(): void {
	if (pillTimer !== null) clearTimeout(pillTimer);
	pillTimer = setTimeout(hidePill, 8000);
}

function holdPill(): void {
	if (pillTimer === null) return;
	clearTimeout(pillTimer);
	pillTimer = null;
}

function hidePill(): void {
	holdPill();
	updated.hidden = true;
}

updated.addEventListener("pointerenter", holdPill);
updated.addEventListener("pointerleave", armPill);
updated.addEventListener("focusin", holdPill);
updated.addEventListener("focusout", armPill);
updatedShow.addEventListener("click", () => {
	if (pillBoard !== undefined) post(event("live.jump", { board: pillBoard }));
	else if (pillTargets.length > 0)
		post(event("live.jump", { target: pillTargets[pillAt++ % pillTargets.length] }));
});
updatedClose.addEventListener("click", hidePill);
document.addEventListener("keydown", (ev) => {
	if (ev.key === "Escape" && !updated.hidden) hidePill();
});

play.addEventListener("click", () => {
	if (readyNow) post(event("canvas.play", {}));
});
document.addEventListener("keydown", (ev) => {
	// In comment mode, Escape ends the mode first: the key handler of the comments does it, and Play stays.
	if (
		ev.key !== "Escape" ||
		ev.defaultPrevented ||
		confirmEl.open ||
		commentOn ||
		boardOfAddress() === null
	)
		return;
	openBoard = undefined;
	post(event("canvas.stop"));
});
window.addEventListener("popstate", fromAddress);

const exportBtn = document.getElementById("export") as HTMLButtonElement;
const exportMenu = document.getElementById("export-menu") as HTMLDivElement;
if (cfg.export && cfg.export.formats.length > 0) exportBtn.hidden = false;

function closeExport(): void {
	if (exportMenu.hidden) return;
	exportMenu.hidden = true;
	exportMenu.replaceChildren();
	exportBtn.setAttribute("aria-expanded", "false");
}

/** Runs one row. The row is busy until the file saves; the other rows stay usable. */
async function runRow(
	cfgExport: ExportConfig,
	row: Row,
	b: HTMLButtonElement,
	busy: HTMLElement,
): Promise<void> {
	if (b.getAttribute("aria-busy") === "true") return;
	b.setAttribute("aria-busy", "true");
	busy.hidden = false;
	try {
		await runExport(cfgExport, row, openBoard);
		closeExport();
		exportBtn.focus();
	} catch (err) {
		showBanner(err instanceof Error ? err.message : String(err));
	} finally {
		b.removeAttribute("aria-busy");
		busy.hidden = true;
	}
}

function openExport(): void {
	const cfgExport = cfg.export;
	if (!cfgExport) return;
	const list = menuRows(cfg.type, cfgExport.formats, openBoard);
	if (list.length === 0) return;
	exportMenu.replaceChildren(
		...list.map((row) => {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "row";
			b.setAttribute("role", "menuitem");
			const text = document.createElement("span");
			text.className = "text";
			const label = document.createElement("span");
			label.className = "label";
			label.textContent = row.label;
			const detail = document.createElement("small");
			detail.textContent = row.detail;
			text.append(label, detail);
			const busy = document.createElement("span");
			busy.className = "busy";
			busy.hidden = true;
			busy.setAttribute("aria-hidden", "true");
			b.append(text, busy);
			b.addEventListener("click", () => void runRow(cfgExport, row, b, busy));
			return b;
		}),
	);
	exportMenu.hidden = false;
	exportBtn.setAttribute("aria-expanded", "true");
	exportMenu.querySelector<HTMLButtonElement>(".row")?.focus();
}

exportBtn.addEventListener("click", () => {
	if (exportMenu.hidden) openExport();
	else closeExport();
});
exportBtn.addEventListener("keydown", (ev) => {
	if (ev.key !== "ArrowDown") return;
	ev.preventDefault();
	if (exportMenu.hidden) openExport();
});
exportMenu.addEventListener("keydown", (ev) => menuKeys(ev, exportMenu, exportBtn, closeExport));

/** The keys of a menu: the arrows and Home and End move between its rows, Escape closes it and returns the focus to its button, and Tab closes it. */
function menuKeys(ev: KeyboardEvent, menu: HTMLElement, btn: HTMLElement, close: () => void): void {
	const items = [...menu.querySelectorAll<HTMLElement>(".row")];
	const at = items.indexOf(document.activeElement as HTMLElement);
	switch (ev.key) {
		case "ArrowDown":
			ev.preventDefault();
			items[(at + 1) % items.length]?.focus();
			return;
		case "ArrowUp":
			ev.preventDefault();
			items[at < 1 ? items.length - 1 : at - 1]?.focus();
			return;
		case "Home":
			ev.preventDefault();
			items[0]?.focus();
			return;
		case "End":
			ev.preventDefault();
			items[items.length - 1]?.focus();
			return;
		case "Escape":
			ev.preventDefault();
			close();
			btn.focus();
			return;
		case "Tab":
			close();
			return;
	}
}

// The version picker, Go to latest and the pill. versions.ts is a lazy chunk: the host page
// loads it at the start when the config has a timeline, and at the first freezeAt or snapshotNow.
const picker: Picker = {
	btn: document.getElementById("versions") as HTMLButtonElement,
	text: document.getElementById("versions-text") as HTMLElement,
	menu: document.getElementById("versions-menu") as HTMLDivElement,
	go: document.getElementById("to-latest") as HTMLButtonElement,
	since: document.getElementById("since") as HTMLDivElement,
	sinceText: document.getElementById("since-text") as HTMLElement,
	sinceShow: document.getElementById("since-show") as HTMLButtonElement,
};
const pickerCfg: PickerConfig = {
	follow: !!cfg.follow,
	n: cfg.n ?? 0,
	latestURL: cfg.latest_url ?? "",
	versionURL: cfg.version_url ?? "",
};
let timeline: Timeline | undefined;
let versions: typeof import("./versions") | null = null;
let versionsLoading: Promise<typeof import("./versions")> | null = null;

/** Loads versions.ts once. The module is in `versions` after the first load, and the menu opens only after it. */
function loadVersions(): Promise<typeof import("./versions")> {
	if (!versionsLoading) {
		versionsLoading = import("./versions");
		void versionsLoading.then((m) => {
			versions = m;
		});
	}
	return versionsLoading;
}

/** Reads a timeline from the config or from a stream event, keeps it, and draws the picker, Go to latest, the pill and the state of the tab from it. Data that is not a timeline changes nothing. */
async function showTimeline(data: unknown): Promise<void> {
	const m = await loadVersions();
	const t = m.readTimeline(data);
	if (!t) return;
	timeline = t;
	state = m.inProgress(t) ? "live" : "saved";
	applyState(document, view());
	m.renderHeader(picker, pickerCfg, t);
}

if (cfg.timeline) void showTimeline(cfg.timeline);

function closeVersions(): void {
	versions?.closeMenu(picker);
}

picker.btn.addEventListener("click", () => {
	if (!picker.menu.hidden) closeVersions();
	else
		void loadVersions().then((m) => {
			if (timeline) m.openMenu(picker, pickerCfg, timeline);
		});
});
picker.menu.addEventListener("keydown", (ev) =>
	menuKeys(ev, picker.menu, picker.btn, closeVersions),
);

/** Goes to an address of the host with the query and the hash of the page. */
function go(url: string): void {
	void loadVersions().then((m) => location.assign(m.withQuery(url, location)));
}

picker.go.addEventListener("click", () => {
	if (cfg.latest_url) go(cfg.latest_url);
});
picker.sinceShow.addEventListener("click", () => {
	if (cfg.latest_url) go(cfg.latest_url);
});

/** Goes to the page of version n. It does nothing when the config has no version address. */
function freezeAt(n: number): void {
	if (!cfg.version_url) return;
	void loadVersions().then((m) =>
		location.assign(m.versionHref(cfg.version_url ?? "", n, location)),
	);
}

/** Saves the newest state as a version and gives its number. It rejects when the config has no snapshot route, or with the message of the host. */
async function snapshotNow(): Promise<number> {
	if (!cfg.snapshot) throw new Error("The page has no snapshot route.");
	const m = await loadVersions();
	return (await m.postSnapshot(cfg.snapshot)).version;
}

// Comment mode and the tests call these two functions.
(window as unknown as { trebiHost: unknown }).trebiHost = { freezeAt, snapshotNow };

// Comment mode. The frame takes picks (comment.pick) and the tray at the right shows the review.
// A page that follows the newest state in progress saves it as a version first: comments are for
// a saved version. tray.ts is a lazy chunk with the DOM of the tray. While the tray is open, the
// stream of the comments route reads the list again.
let commentList: CommentRecord[] = [];
let commentBatches: TrayState["batches"] = [];
let tab: Tab = "pending";
let composer: Composer | null = null;
let focusId: string | null = null;
/** The thread whose popover of its origin shows. */
let origin: string | null = null;
/** The thread that the next loaded frame scrolls to. */
let pendingFocus: string | null = null;
/** The pins that the frame says that it has. */
let boxed = new Set<string>();
let commentStream: EventSource | null = null;
let trayLoading: Promise<typeof import("./tray")> | null = null;

const threadsOf = () => commentThreads(commentList, cfg.comments?.version ?? 0);

async function renderTray(): Promise<void> {
	trayLoading ??= import("./tray");
	const m = await trayLoading;
	if (!commentOn) return;
	const t = threadsOf();
	m.render(tray, {
		tab,
		counts: tabCounts(t),
		threads: t,
		pending: commentList.filter((c) => c.state === "pending").length,
		composer,
		focus: focusId,
		crop: cfg.comments?.crop,
		batches: commentBatches,
		view: cfg.comments?.version ?? 0,
		origin,
	});
	focusId = null;
}

/** Sends the reports of a page to the comments route, then reads the list again. A state in progress stores nothing. */
async function anchored(reports: AnchorReport[]): Promise<void> {
	const comments = cfg.comments;
	if (!comments || comments.version === 0 || reports.length === 0) return;
	try {
		await sendAnchored(comments, { version: comments.version, reports });
	} catch (err) {
		showBanner(messageOf(err));
		return;
	}
	await refreshComments();
}

/** Scrolls the frame to the pin of a thread, or centers the board of a canvas on it. A thread that a page must still find opens its origin when the page has no pin for it. */
function showPin(id: string): void {
	const t = threadsOf().find((x) => x.root.id === id);
	if (t?.root.match?.status === "pending" && !boxed.has(id)) {
		openVersion(t.root.version, id);
		return;
	}
	if (canvas && t?.root.anchor.board) post(event("live.jump", { board: t.root.anchor.board }));
	post(event("comment.focus", { comment: id }));
}

/** Goes to the page of version n with the tray open on a thread. The address keeps its query, so the page of that version opens the thread. */
function openVersion(n: number, id: string): void {
	if (!cfg.version_url) return;
	const u = new URL(location.href);
	u.searchParams.set("thread", id);
	u.searchParams.set("comment", "1");
	history.replaceState(null, "", u.pathname + u.search + u.hash);
	freezeAt(n);
}

/** Reads the list, then tells the frame: a doc draws its marks again, and a page draws its pins. */
async function refreshComments(): Promise<void> {
	if (!cfg.comments) return;
	try {
		const page = await listComments(cfg.comments);
		commentList = page.comments;
		commentBatches = page.batches.map((b) => ({
			id: b.id,
			count: b.comments.length,
			delivery: deliveryLine(b),
		}));
	} catch (err) {
		showBanner(messageOf(err));
		return;
	}
	commentPins = pinsOf(threadsOf());
	post(event("comments.changed"));
	post(event("comment.pins", { pins: commentPins }));
	await renderTray();
}

function openTray(after?: () => void): void {
	tray.hidden = false;
	// Each frame of the stream reads the list again: the answer of an agent shows with no reload.
	commentStream = new EventSource(`${cfg.comments?.url}/stream`);
	commentStream.addEventListener("comments", () => void refreshComments());
	void refreshComments().then(after);
}

// A hidden page closes the stream of the comments, as it does with the change stream.
document.addEventListener("visibilitychange", () => {
	if (!commentOn) return;
	commentStream?.close();
	if (!document.hidden) openTray();
});

/** Comment mode on or off. On, the frame takes picks and the tray opens with the stream of the comments route. */
function setComment(on: boolean): void {
	if (on === commentOn || (on && !cfg.comments)) return;
	commentOn = on;
	commentBtn.setAttribute("aria-pressed", String(on));
	commentHint.hidden = !on || cfg.type === "doc";
	post(event("comment.mode", { on }));
	focusBoard();
	if (on) {
		openTray();
		return;
	}
	commentStream?.close();
	commentStream = null;
	composer = null;
	snapshotWaiter = null;
	tray.hidden = true;
	tray.replaceChildren();
}

/** In Play, gives the focus to the board, so that the arrows move between the boards. */
function focusBoard(): void {
	if (openBoard !== undefined) frame.focus();
}

function openComposer(c: Composer): void {
	composer = c;
	void renderTray();
}

/** A key of the page or of the frame: `c` changes the mode. Escape closes the popover of an origin, then the composer, else it ends the mode. */
function commentKey(key: "c" | "Escape"): void {
	if (key === "Escape" && origin) {
		origin = null;
		void renderTray();
		return;
	}
	if (key === "Escape" && composer) {
		composer = null;
		focusBoard();
		void renderTray();
		return;
	}
	setComment(!commentOn);
}

/**
 * Comment mode starts on a fixed view. A page that follows the newest state goes to the page of
 * a version with comment=1 in its address, which starts the mode there: the newest version, or
 * the version that the snapshot makes when the newest state is in progress.
 */
async function startComments(): Promise<void> {
	const m = await loadVersions();
	const t = timeline ?? m.readTimeline(cfg.timeline);
	if (!cfg.follow || !t || !cfg.version_url) {
		setComment(true);
		return;
	}
	let n = m.newest(t);
	if (m.inProgress(t)) {
		commentBtn.setAttribute("aria-busy", "true");
		try {
			n = await snapshotNow();
		} catch (err) {
			// With no version to go to, the error of the host says why.
			if (n === 0) {
				showBanner(messageOf(err));
				return;
			}
		} finally {
			commentBtn.removeAttribute("aria-busy");
		}
	}
	const u = new URL(location.href);
	u.searchParams.set("comment", "1");
	history.replaceState(null, "", u.pathname + u.search + u.hash);
	freezeAt(n);
}

/** The controls of the tray: the tabs, the composer, and the actions of a thread. An error shows in the banner with the text of the host. */
tray.addEventListener("click", async (ev) => {
	const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-tab], [data-act]");
	const comments = cfg.comments;
	if (!b || !comments) return;
	if (b.dataset.tab) {
		tab = b.dataset.tab as Tab;
		focusId = null;
		void renderTray();
		return;
	}
	const act = b.dataset.act ?? "";
	const id = b.dataset.id ?? "";
	const all = threadsOf();
	const t = all.find((x) => x.root.id === id);
	if (act === "show" && t) {
		const target = t.target;
		if ("open" in target) openVersion(target.open, target.comment);
		else showPin(target.scroll);
		return;
	}
	if (act === "origin" && t) {
		origin = origin === t.root.id ? null : t.root.id;
		void renderTray();
		return;
	}
	if (act === "open" && t) {
		openVersion(t.root.version, t.root.id);
		return;
	}
	if (act === "goto" && t?.root.addressed) {
		freezeAt(t.root.addressed);
		return;
	}
	if (act === "cancel") {
		composer = null;
		focusBoard();
	} else if (act === "edit" && t)
		composer = { label: "Edit comment", anchor: t.root.anchor, edit: id, text: t.root.text };
	else if (act === "reply" && t)
		composer = {
			label: `Reply to comment ${all.indexOf(t) + 1}`,
			anchor: t.root.anchor,
			parent: id,
		};
	else if (act === "crop") {
		const img = b.querySelector("img");
		if (img) showCrop(img.src, img.alt);
		return;
	} else {
		const text =
			tray
				.querySelector<HTMLTextAreaElement>(
					`[data-key="${act === "submit" ? "note" : "composer"}"]`,
				)
				?.value.trim() ?? "";
		b.disabled = true;
		try {
			if (act === "save" && composer?.edit) await editComment(comments, composer.edit, text);
			else if (act === "save" && composer)
				await addComment(comments, {
					anchor: composer.anchor,
					text,
					parent_id: composer.parent,
					snapshot: composer.snapshot,
				});
			else if (act === "delete") await removeComment(comments, id);
			else if (act === "resolve") await resolveThread(comments, id);
			else if (act === "submit") await submitComments(comments, text);
			if (act === "save") composer = null;
			if (act === "save" || act === "submit") focusBoard();
			await refreshComments();
		} catch (err) {
			showBanner(messageOf(err));
		}
	}
	void renderTray();
});

document.addEventListener("keydown", (ev) => {
	if (
		ev.defaultPrevented ||
		ev.repeat ||
		ev.ctrlKey ||
		ev.metaKey ||
		ev.altKey ||
		confirmEl.open ||
		cropDialog.open
	)
		return;
	const field = (ev.target as HTMLElement | null)?.closest(
		"input, textarea, select, [contenteditable]",
	);
	if (ev.key === "Escape" && commentOn) commentKey("Escape");
	else if (!field && (ev.key === "c" || ev.key === "C") && cfg.comments) commentKey("c");
});

commentBtn.addEventListener("click", () => {
	if (commentOn) setComment(false);
	else void startComments();
});

// The address can ask for comment mode at load: a freeze puts comment=1 in it. A thread=<id>
// opens the tray on that thread and the frame on its pin. Both go out of the address, so that a
// reload or a link that keeps the query does not start the mode again.
const atLoad = new URL(location.href).searchParams;
if (cfg.comments && (atLoad.get("comment") === "1" || atLoad.has("thread"))) {
	const thread = atLoad.get("thread");
	const u = new URL(location.href);
	u.searchParams.delete("comment");
	u.searchParams.delete("thread");
	history.replaceState(null, "", u.pathname + u.search + u.hash);
	commentOn = true;
	commentBtn.setAttribute("aria-pressed", "true");
	commentHint.hidden = cfg.type === "doc";
	openTray(() => focusThread(thread));
}

/** Opens the tab of a thread that the address named, and shows its pin when the frame has it. */
function focusThread(id: string | null): void {
	if (!id) return;
	const t = threadsOf().find((x) => x.root.id === id);
	if (!t) return;
	tab = t.tab;
	focusId = id;
	pendingFocus = id;
	void renderTray().then(() => {
		if (loading === "done" && pendingFocus === id) {
			pendingFocus = null;
			showPin(id);
		}
	});
}

// A click elsewhere closes an open menu or picker. A button toggles its own menu with its click.
document.addEventListener("pointerdown", (ev) => {
	if (!exportMenu.hidden && ev.target !== exportBtn && !exportMenu.contains(ev.target as Node))
		closeExport();
	if (!picker.menu.hidden && ev.target !== picker.btn && !picker.menu.contains(ev.target as Node))
		closeVersions();
	if (
		!sessionPop.hidden &&
		!sessionBtn.contains(ev.target as Node) &&
		!sessionPop.contains(ev.target as Node)
	)
		closeSession();
});

// The Share control. share.ts is a lazy chunk: the host page loads it at the first click.
// The Live control goes to the other view: the live draft, or the newest saved version.
// A page with a timeline has the version picker in its place.
const liveBtn = document.getElementById("live") as HTMLButtonElement;
const switchURL = cfg.switch;
if (switchURL && !cfg.timeline) {
	const on = cfg.state === "live" || cfg.state === "waiting";
	liveBtn.setAttribute("aria-pressed", String(on));
	liveBtn.title = on ? "Show the newest saved version" : "Show the live draft";
	liveBtn.hidden = false;
	liveBtn.addEventListener("click", () => {
		// Keep the query and the hash, for example the board that Play shows.
		const to = new URL(switchURL, location.href);
		to.search = location.search;
		to.hash = location.hash;
		location.assign(to.href);
	});
}

const shareBtn = document.getElementById("share") as HTMLButtonElement;
const sharePop = document.getElementById("share-pop") as HTMLDivElement;
if (cfg.share) shareBtn.hidden = false;

let shareList: Share[] = [];
let shareLatest = true;
let shareModule: Promise<typeof import("./share")> | null = null;

function loadShare(): Promise<typeof import("./share")> {
	shareModule ??= import("./share");
	return shareModule;
}

/** The state of the popover: the scopes of the config, the shares of the host, and the toggle. */
function shareState(): PopoverState | null {
	if (!cfg.share) return null;
	return {
		scopes: cfg.share.scopes,
		shares: shareList,
		version: cfg.share.version,
		latest: shareLatest,
	};
}

/** The key of a control of the popover, to find it again after a render. */
function controlKey(el: HTMLElement): string | null {
	const control = el.closest<HTMLElement>("[data-share]");
	if (control) return `action:${control.dataset.share ?? ""}:${control.dataset.id ?? ""}`;
	const input = el as HTMLInputElement;
	if (input.name === "share-version") return `radio:${input.value}`;
	return null;
}

/** Puts the focus back on the control that a render replaced. */
function focusControl(key: string): void {
	const [kind, action, id] = key.split(":");
	if (kind === "radio") {
		sharePop.querySelector<HTMLInputElement>(`input[value="${action}"]`)?.focus();
		return;
	}
	if (kind !== "action") return;
	const buttons = [...sharePop.querySelectorAll<HTMLButtonElement>(`[data-share="${action}"]`)];
	(buttons.find((b) => b.dataset.id === id) ?? buttons[0])?.focus();
}

/** Renders the popover when it is open. The module is loaded by then. The render replaces the nodes, so the focus comes back to its control. */
async function renderShare(): Promise<void> {
	const state = shareState();
	if (!state || sharePop.hidden) return;
	const mod = await loadShare();
	if (sharePop.hidden) return;
	const active = sharePop.ownerDocument.activeElement as HTMLElement | null;
	const focused = active && sharePop.contains(active) ? controlKey(active) : null;
	mod.renderPopover(sharePop, state);
	if (focused) focusControl(focused);
}

function closeShare(): void {
	if (sharePop.hidden) return;
	sharePop.hidden = true;
	sharePop.replaceChildren();
	shareBtn.setAttribute("aria-expanded", "false");
}

/** Opens the popover, then loads the list of the shares. An error shows in the banner. */
async function openShare(): Promise<void> {
	if (!cfg.share) return;
	sharePop.hidden = false;
	shareBtn.setAttribute("aria-expanded", "true");
	await renderShare();
	sharePop.querySelector<HTMLElement>("input, button")?.focus();
	try {
		const mod = await loadShare();
		shareList = (await mod.listShares(cfg.share)).shares;
		await renderShare();
	} catch (err) {
		showBanner(err instanceof Error ? err.message : String(err));
	}
}

shareBtn.addEventListener("click", () => {
	if (sharePop.hidden) void openShare();
	else closeShare();
});

/** The message of an error of a route of the host. */
function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

sharePop.addEventListener("click", async (ev) => {
	const control = (ev.target as HTMLElement).closest<HTMLElement>("[data-share]");
	const action = control?.dataset.share;
	if (!action || !control || !cfg.share) return;
	const mod = await loadShare();
	const button = control as HTMLButtonElement;
	try {
		if (action === "make") {
			button.disabled = true;
			const share = await mod.makeShare(cfg.share, shareLatest ? 0 : cfg.share.version);
			shareList = [...shareList.filter((s) => s.id !== share.id), share];
			await renderShare();
			sharePop.querySelector<HTMLElement>('[data-share="copy"]')?.focus();
			return;
		}
		if (action === "copy") {
			const state = shareState();
			const share = state ? mod.currentShare(state) : undefined;
			if (!share) return;
			if (await mod.copyText(document, share.url)) {
				button.textContent = "Copied";
				return;
			}
			// The clipboard refused: the popover selects the link, so the reader copies it by hand.
			const a = sharePop.querySelector<HTMLAnchorElement>(".link a");
			if (a) {
				const range = document.createRange();
				range.selectNodeContents(a);
				const selection = window.getSelection();
				selection?.removeAllRanges();
				selection?.addRange(range);
			}
			return;
		}
		if (action === "revoke") {
			button.disabled = true;
			const id = control.dataset.id ?? "";
			await mod.revokeShare(cfg.share, id);
			shareList = shareList.filter((s) => s.id !== id);
			await renderShare();
		}
	} catch (err) {
		button.disabled = false;
		showBanner(messageOf(err));
	}
});

// The toggle Latest / Only v<n> renders the link of that choice.
sharePop.addEventListener("change", (ev) => {
	const input = ev.target as HTMLInputElement;
	if (input.name !== "share-version") return;
	shareLatest = input.value === "latest";
	void renderShare();
});

/** Keeps Tab inside an open popover: Tab from the last control goes to the first, and Shift+Tab from the first goes to the last. */
function trapTab(ev: KeyboardEvent, pop: HTMLElement): void {
	if (ev.key !== "Tab") return;
	const items = [...pop.querySelectorAll<HTMLElement>("button, input, a[href]")].filter(
		(item) => !(item as HTMLButtonElement).disabled,
	);
	const first = items[0];
	const last = items[items.length - 1];
	if (!first || !last) return;
	if (ev.shiftKey && document.activeElement === first) {
		ev.preventDefault();
		last.focus();
	} else if (!ev.shiftKey && document.activeElement === last) {
		ev.preventDefault();
		first.focus();
	}
}

// Escape closes the popover and returns the focus to Share. Tab stays inside while it is open.
sharePop.addEventListener("keydown", (ev) => {
	if (ev.key === "Escape") {
		ev.preventDefault();
		closeShare();
		shareBtn.focus();
		return;
	}
	trapTab(ev, sharePop);
});

// The session chip shows the link of the artifact to an agent session. sessionChip.ts is eager,
// so the chip reads the link at load. session.ts is a lazy chunk: the picker loads at the first
// click on the chip.
const sessionBtn = document.getElementById("session") as HTMLButtonElement;
const sessionSym = document.getElementById("session-sym") as HTMLElement;
const sessionText = document.getElementById("session-text") as HTMLElement;
const sessionState = document.getElementById("session-state") as HTMLElement;
const sessionPop = document.getElementById("session-pop") as HTMLDivElement;
const sessionCfg = cfg.session;

let link: SessionLink = { state: "none" };
/** The sessions of the last list. An open picker draws them again after a change of the link. */
let sessionRows: AgentSession[] = [];
let sessionLoading: Promise<typeof import("./session")> | null = null;

function loadSession(): Promise<typeof import("./session")> {
	sessionLoading ??= import("./session");
	return sessionLoading;
}

/** Keeps the link, draws the chip, and draws an open picker. */
async function showLink(next: SessionLink): Promise<void> {
	link = next;
	const view = sessionChip(link);
	sessionSym.textContent = view.symbol;
	sessionText.textContent = view.text;
	sessionState.textContent = view.state ? `· ${view.state}` : "";
	sessionBtn.dataset.state = link.state;
	sessionBtn.hidden = false;
	if (!sessionPop.hidden) (await loadSession()).renderPicker(sessionPop, link, sessionRows);
}

/** Reads the link. A read that fails keeps the chip and shows no banner. */
function readSession(): void {
	if (sessionCfg)
		void readLink(sessionCfg)
			.then(showLink)
			.catch(() => undefined);
}

function closeSession(): void {
	if (sessionPop.hidden) return;
	sessionPop.hidden = true;
	sessionPop.replaceChildren();
	sessionBtn.setAttribute("aria-expanded", "false");
}

/** Opens the picker when its list arrives. An error closes it and shows in the banner. */
async function openSession(session: SessionConfig): Promise<void> {
	sessionPop.hidden = false;
	sessionBtn.setAttribute("aria-expanded", "true");
	sessionPop.focus();
	try {
		const mod = await loadSession();
		sessionRows = await mod.listSessions(session);
		mod.renderPicker(sessionPop, link, sessionRows);
	} catch (err) {
		closeSession();
		showBanner(messageOf(err));
	}
}

if (sessionCfg) {
	readSession();
	// The link can change while the page is open: read it again while the tab shows.
	const readWhenVisible = () => {
		if (!document.hidden) readSession();
	};
	setInterval(readWhenVisible, 20_000);
	document.addEventListener("visibilitychange", readWhenVisible);
}

sessionBtn.addEventListener("click", () => {
	if (!sessionCfg) return;
	if (sessionPop.hidden) void openSession(sessionCfg);
	else closeSession();
});

/** A row links its session. Unlink clears the link. An error shows in the banner. */
sessionPop.addEventListener("click", async (ev) => {
	const control = (ev.target as HTMLElement).closest<HTMLElement>("[data-session]");
	if (!control || !sessionCfg) return;
	try {
		const mod = await loadSession();
		showLink(await mod.setLink(sessionCfg, control.dataset.session ?? ""));
	} catch (err) {
		showBanner(messageOf(err));
	}
});

// The arrows move between the rows. Escape closes the picker and returns the focus to the chip.
// Tab stays inside.
sessionPop.addEventListener("keydown", (ev) => {
	if (ev.key === "Tab") {
		trapTab(ev, sessionPop);
		return;
	}
	menuKeys(ev, sessionPop, sessionBtn, closeSession);
});

// A click elsewhere closes the popover.
document.addEventListener("pointerdown", (ev) => {
	if (sharePop.hidden || ev.target === shareBtn || sharePop.contains(ev.target as Node)) return;
	closeShare();
});

window.addEventListener("message", (ev: MessageEvent) => {
	if (!frame.contentWindow || ev.source !== frame.contentWindow) return;
	const data = ev.data;
	if (!isRecord(data) || data.v !== PROTOCOL || typeof data.type !== "string") return;
	const f = data as Frame;
	switch (f.type) {
		case "hello":
			if (typeof f.runtime === "string") void onHello(f);
			return;
		case "request":
			void onRequest(f as unknown as RequestFrame);
			return;
		case "event":
			onPageEvent(f as unknown as EventFrame);
			return;
		case "cancel":
			if (typeof f.id === "string") cancelled.add(f.id);
			return;
	}
});

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme);

/** Takes the paths that changed in the folder of the page. A fixed page uses only the timeline events. */
function filesChanged(paths: string[]): void {
	if (fixed || paths.length === 0) return;
	if (state === "waiting") {
		// The first change of the files makes a waiting draft live.
		state = "live";
		applyState(document, view());
	}
	if (paths.includes("trebi.json")) {
		// The kind of the page can change: the host page loads again in full.
		location.reload();
		return;
	}
	// A canvas and a page that can patch itself get the paths: they change in place.
	if (canvas || liveReady) {
		post(event("files.changed", { paths }));
		return;
	}
	// A page that cannot patch loads again. A page still loading reads the new files itself.
	dirty = true;
	if (loading === "done") mountFrame();
}

/** Follows the change stream. A browser permits six connections to one host for all its tabs, so a hidden page closes its stream. */
function follow(): void {
	let source: EventSource | null = null;
	// The files at the last tree event. With no tree, a page cannot learn what it missed, so it keeps its stream.
	let tree: Record<string, string> | null = null;
	const rest = () => {
		if (document.hidden && tree) {
			source?.close();
			source = null;
		}
	};
	const open = () => {
		source = new EventSource(cfg.reload as string);
		// A plain message with no event name loads the frame again, as before. A fixed page never loads its frame again.
		source.onmessage = () => {
			if (!fixed) mountFrame();
		};
		// Each connection starts with the tree: the files that differ changed while there was no stream.
		source.addEventListener("tree", (ev) => {
			const next = JSON.parse((ev as MessageEvent<string>).data) as Record<string, string>;
			const old = tree ?? next;
			tree = next;
			filesChanged(Object.keys({ ...old, ...next }).filter((p) => old[p] !== next[p]));
			rest();
		});
		// The change stream names the files that changed.
		source.addEventListener("files", (ev) => {
			const paths = changedPaths((ev as MessageEvent).data);
			// The marks of these files are old: the next tree names them again.
			for (const p of paths) delete tree?.[p];
			filesChanged(paths);
		});
		// The stream sends the saved versions and the count of the changed files after each save.
		source.addEventListener("timeline", (ev) => void showTimeline((ev as MessageEvent).data));
	};
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) rest();
		else if (!source) open();
	});
	open();
}

if (cfg.reload) follow();

mountFrame();
