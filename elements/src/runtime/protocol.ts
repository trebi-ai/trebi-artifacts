import type { Point, Rect, Size } from "../canvas/camera";

// The wire format of trebi-artifact/1. The fixtures in contract/ own it.

export const PROTOCOL = "trebi-artifact/1";

/** The most lines of one `log.write`, and the most bytes of the JSON of one line. */
export const MAX_LOG_LINES = 20;
export const MAX_LOG_LINE_BYTES = 2 * 1024;

/** The most bytes of the HTML of a snapshot of a page. */
export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

export const CAPABILITY_NAMES = [
	"data",
	"connectors",
	"db",
	"ask",
	"downloads",
	"assets",
	"comments",
	"user",
	"chat",
	"log",
] as const;
export type CapabilityName = (typeof CAPABILITY_NAMES)[number];

export const ERROR_CODES = [
	"not_declared",
	"pending_access",
	"not_allowed",
	"denied",
	"confirm_required",
	"operation_off",
	"rate_limited",
	"held",
	"refused",
	"invalid",
	"operation_failed",
	"unavailable",
	"unauthorized",
	"too_large",
	"conflict",
	"revoked",
	"not_picked",
	"in_use",
	"needs_approval",
	"page_closed",
	"page_timeout",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorBody {
	code: string;
	message: string;
	details?: Record<string, unknown>;
}

// Frames

export interface HelloFrame {
	v: typeof PROTOCOL;
	type: "hello";
	runtime: string;
}

export interface ReadyFrame {
	v: typeof PROTOCOL;
	type: "ready";
	artifact: { id: string; version: number; title: string; type: string };
	capabilities: CapabilityName[];
	/** `owner`, `share` (the id is the share), `export`, or `network`: a person of the private network on a page of an app (the id is `tailnet:<login>`). */
	viewer: { kind: string; id: string };
	params?: Record<string, string>;
}

export interface RequestFrame {
	v: typeof PROTOCOL;
	type: "request";
	id: string;
	capability: CapabilityName;
	method: string;
	args?: unknown;
}

export interface ResponseFrame {
	v: typeof PROTOCOL;
	type: "response";
	id: string;
	result: unknown;
}

export interface ErrorFrame {
	v: typeof PROTOCOL;
	type: "error";
	id: string;
	error: ErrorBody;
}

export interface EventFrame {
	v: typeof PROTOCOL;
	type: "event";
	name: string;
	data?: unknown;
}

export interface CancelFrame {
	v: typeof PROTOCOL;
	type: "cancel";
	id: string;
}

/** A frame that the host sends to the page. */
export type Inbound = ReadyFrame | ResponseFrame | ErrorFrame | EventFrame;

// Events

export interface HostEventData {
	"dataset.changed": { dataset: string; version: number };
	"access.changed": undefined;
	theme: { mode: "light" | "dark" };
	params: Record<string, string>;
	/** Asks the page for an image of each block. `blocks` limits it to those ids. */
	snapshot: { request: string; blocks?: string[] };
	"comments.changed": undefined;
	/** The canvas viewer starts Play at this board, or moves Play to it. No board: the first board. */
	"canvas.play": { board?: string };
	/** The canvas viewer ends Play. */
	"canvas.stop": undefined;
	/** The files of the folder that changed. The host page sends it to a canvas, and to a page that sent `page.live`. The canvas viewer sends it to the frame of a board that sent `page.live`, with the path of that board. */
	"files.changed": { paths: string[] };
	/** The scroll position to restore after a reload. `anchor` returns the view to the same element. */
	"scroll.restore": { x: number; y: number; anchor?: ScrollAnchor };
	/** Shows a change of the page: `target` is the opaque id of a `page.patched` change. `board` is a board of a canvas: the canvas viewer centers it. */
	"live.jump": { target?: string; board?: string };
	/** Comment mode is on or off. On, the page takes the element, the text, the pixel or the region that the person picks. */
	"comment.mode": { on: boolean };
	/** One pin for each thread that can show on the page: a missing anchor has no pin. `n` is the version of the anchor. */
	"comment.pins": { pins: Pin[] };
	/** The canvas viewer to a board: the pointer is at this point of the board, in its pixels. `pick` asks for an anchor. `zoom` is the zoom of the canvas; the board keeps its screen size. */
	"comment.probe": { x: number; y: number; pick?: boolean; zoom?: number };
	/** The canvas viewer to a board: a person drew this box on the board. The board answers `comment.under`. */
	"comment.region": { box: Rect };
	/** The host page, or the canvas viewer in Play, asks a frame for a copy of its DOM. The frame answers `comment.snapshotted`. */
	"comment.snapshot": undefined;
}
export type HostEventName = keyof HostEventData;

export interface PageEventData {
	"page.error": { message: string; stack?: string };
	/** The page drew its first view. It comes once for each load. */
	"page.ready": undefined;
	/** The canvas viewer shows this board in Play. */
	"canvas.open": { board: string };
	/** Play ended. board.js also sends it to the viewer on an Escape that the board does not handle. */
	"canvas.close": undefined;
	/** Only board.js sends it, to the viewer: a click on a link to an .html file of the same origin. */
	"canvas.link": { href: string };
	/** Only board.js sends it, to the viewer: an arrow key that the board does not handle. */
	"canvas.step": { by: 1 | -1 };
	/** A click on a comment anchor (`comment`) or on a block (`block`). */
	"comment.focus": { comment?: string; block?: string };
	/** The scroll position of the page. live.js sends it, at most once each 200 ms. */
	"page.scroll": { x: number; y: number; anchor?: ScrollAnchor };
	"snapshot.result": { request: string; images: Record<string, BlockImage> };
	/** The page can patch itself in place: the host, or the canvas viewer for a board, sends `files.changed` from now on. */
	"page.live": { patch: boolean };
	/**
	 * What a patch of the page changed. `board` is the path of a board of a canvas: the canvas
	 * viewer sends it with a first change of kind `board` whose label is the title.
	 */
	"page.patched": { changes: Change[]; board?: string };
	/** The page cannot patch: the host, or the canvas viewer for a board, makes a new frame and returns to `anchor`. */
	"page.remount": { anchor?: ScrollAnchor };
	/** The element, the text, the pixel, the region or the board that the person picked for a comment. A board in Play sends it to the canvas viewer. `live` is true when the page has a script of its own or a `t-*` element, so its state can differ from its file. The canvas viewer in Play adds the `snapshot` that the frame answered. */
	"comment.pick": { anchor: Anchor; live?: boolean; snapshot?: DOMSnapshot };
	/** A key that the person pressed in the frame: `c` or `Escape`. */
	"comment.key": { key: "c" | "Escape" };
	/** A board answers `comment.probe`: the box of the element at the point, and its anchor when the viewer asked for a pick. */
	"comment.hit": { box?: Box; anchor?: Anchor };
	/** A board answers `comment.pins`: the box of each element of a pin, by comment id. */
	"comment.boxes": { boxes: Record<string, Box> };
	/** A board answers `comment.region`: the top elements that are fully in the box, and the pixels of the picture under it. */
	"comment.under": { under: ElementAnchor[]; image?: ImageBox };
	/** A frame answers `comment.snapshot`: the HTML of its DOM, or `skipped` when it is over `MAX_SNAPSHOT_BYTES`. */
	"comment.snapshotted": { html?: string; skipped?: "too_large" };
	/** A page, or the canvas viewer for a board, sends the anchors of the pins as it measured them. The host posts them to the comments route. */
	"comment.anchored": { reports: AnchorReport[] };
}

/** The element that keeps the place of the reader across a change. `path` is a child-index path from `body`. */
export interface ScrollAnchor {
	path: string;
	id?: string;
	text?: string;
	offset: number;
}

/** One change that a patch of the page made. `target` is an opaque id for `live.jump`. */
export interface Change {
	kind: string;
	label: string;
	target: string;
}
export type PageEventName = keyof PageEventData;

export type ThemeEvent = HostEventData["theme"];

// Methods: arguments and results

export interface Display {
	subject?: string;
	before?: string;
}

export interface ConnectorsCallArgs {
	connection: string;
	operation: string;
	input?: Record<string, unknown>;
	save_as?: string;
	display?: Display;
}

export interface CallResult {
	format: string;
	output?: unknown;
	text?: string;
	rows?: { columns: string[]; values: string[][] };
	took_ms: number;
}

export interface DeclaredOp {
	connection: string;
	operation: string;
	label: string;
	write: boolean;
	access: "pending" | "allowed" | "denied";
	gate: "on" | "ask" | "off";
}

export interface DbRecord {
	collection: string;
	key: string;
	doc: unknown;
	revision: number;
	updated_at: string;
}

export interface DbKeyArgs {
	collection: string;
	key: string;
}
export interface DbPutArgs extends DbKeyArgs {
	doc: unknown;
	if_revision?: number;
}
export interface DbListArgs {
	collection: string;
	after?: string;
	limit?: number;
}
export interface DbListResult {
	items: DbRecord[];
	next_after?: string;
}

export interface AskArgs {
	prompt: string;
	data?: unknown;
	format?: "text" | "json";
}
export interface AskResult {
	text?: string;
	json?: unknown;
	took_ms: number;
}

export interface DatasetInfo {
	name: string;
	version: number;
	rows: number;
	bytes: number;
	files: number;
	as_of: string | null;
	error?: string;
	source?: string;
	refresh?: string;
	writable: boolean;
}

export interface DatasetVersion {
	artifact_id: string;
	name: string;
	version: number;
	reason: string;
	actor?: string;
	inputs?: Record<string, string>;
	rows: number;
	bytes: number;
	warnings?: string[];
	error?: string;
	took_ms: number;
	created_at: string;
}

export interface DataRefreshArgs {
	dataset: string;
	inputs?: Record<string, string>;
}
export interface DataAppendArgs {
	dataset: string;
	columns: string[];
	rows: string[][];
}

/** The image of one block. `png` is base64. */
export interface BlockImage {
	png?: string;
	svg?: string;
}

/** A rectangle in pixels of the document of a page, or of a board of a canvas. */
export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** An element of a page. `oid` is its `data-oid`, `id` its id, and `path` a path from `body`: each step is the tag name, with the 1-based place of the element among the siblings of that tag in brackets when there is more than one, for example `body/main/p[2]`. `text` is an excerpt of at most 80 characters. `box` is its rectangle when the page sent it. */
export interface ElementAnchor {
	oid?: string;
	id?: string;
	path?: string;
	tag: string;
	text?: string;
	box?: Box;
}

/** A pixel of a picture. `path` is the picture in the bundle, and `src` the URL of one that is not. `natural` is the size that the browser gives the picture. `x` and `y` are pixels in that size; `fx` and `fy` are the same pixel as a fraction from 0 to 1. */
export interface ImagePoint {
	path?: string;
	src?: string;
	natural: Size;
	x: number;
	y: number;
	fx: number;
	fy: number;
}

/** A region on a picture: `box` is in natural pixels. */
export interface ImageBox {
	path?: string;
	src?: string;
	natural: Size;
	box: Rect;
}

/** A place in a doc, a page, or a board. `block` alone is the whole block. `quote` is text; `prefix` and `suffix` tell equal quotes apart. `board` is a board of a canvas. `element` is an element of a page. A text anchor of a page can also have the element of the block that holds the quote. `point` is a pixel of a picture, with the `element` of the picture. `region` is a box in the pixels of the page or of the board, with `image` on a picture and `under`, the top elements that are fully in it. `canvas` is a position on the empty surface of a canvas, and `near` is its nearest board. `viewport` is the size of the page frame. */
export interface Anchor {
	block?: string;
	quote?: string;
	prefix?: string;
	suffix?: string;
	board?: string;
	element?: ElementAnchor;
	point?: ImagePoint;
	region?: Rect;
	image?: ImageBox;
	under?: ElementAnchor[];
	canvas?: Point;
	near?: string;
	viewport?: Size;
}

/** Where the anchor of an older version stands in a version: `same`, `changed`, `missing`, or `pending` (a script builds the place, so a page must find it). */
export type AnchorStatus = "same" | "changed" | "missing" | "pending";

/** The place of an anchor of an older version in version `version`. `anchor` is the locator in that version; it is absent when the status is `missing`. `changes` holds `text`, `box`, `image` or `board`. `check` is `source` (the files of the version) or `layout` (a page measured it). */
export interface AnchorMatch {
	version: number;
	status: AnchorStatus;
	anchor?: Anchor;
	changes?: string[];
	check: "source" | "layout";
}

/** One anchor of a page as its browser measured it. */
export interface AnchorReport {
	comment_id: string;
	status: AnchorStatus;
	anchor?: Anchor;
	changes?: string[];
}

/** A copy of the DOM of a page, or of a board, as it was on the screen at a comment. `board` is the path of that board. `viewport` is the size of the page frame. */
export interface DOMSnapshot {
	html: string;
	board?: string;
	viewport: Size;
}

/** The crop of a comment: a small picture of its place. `reason` says why there is none. */
export interface CommentCrop {
	state: "queued" | "ready" | "none";
	reason?: string;
	w?: number;
	h?: number;
}

export type CommentState = "pending" | "open" | "sent" | "addressed" | "resolved";

export interface CommentRecord {
	id: string;
	artifact_id: string;
	version: number;
	parent_id?: string;
	anchor: Anchor;
	text: string;
	author_kind: string;
	author: string;
	state: CommentState;
	/** The submit that sent the comment. */
	batch?: string;
	/** The version that the answer of the agent names. */
	addressed?: number;
	/** Where the anchor stands in the version that the page shows. `version` is the origin of the comment. */
	match?: AnchorMatch;
	orphaned?: boolean;
	/** The crop of the comment. A reply has none. */
	crop?: CommentCrop;
	conversation_id?: string;
	revision: number;
	created_at: string;
	updated_at: string;
}

/** How a batch goes to the agent. `state` is `queued` (the batch waits), `sending` (a path has it), or `delivered`. `label` says the state in words. `at` is when the state was set, in RFC 3339. */
export interface BatchDelivery {
	state: DeliveryState;
	label: string;
	at?: string;
}

export type DeliveryState = "queued" | "sending" | "delivered";

/** One submit of the pending comments of an artifact. `version` is the version that the page showed. `comments` lists their ids. `delivery` says how the batch goes to the agent. */
export interface Batch {
	id: string;
	artifact_id: string;
	version: number;
	note: string;
	comments: string[];
	author: string;
	created_at: string;
	delivery?: BatchDelivery;
}

/** The body of the POST that adds a comment, or a reply with `parent_id`, to the comments route. `snapshot` is a copy of the DOM of the page, for the crop of the comment. A reply has none. */
export interface CommentNewArgs {
	version: number;
	anchor: Anchor;
	text: string;
	parent_id?: string;
	snapshot?: DOMSnapshot;
}

/** The body of the POST of the reports of a page to the comments route of the host: the version of the page, and the reports. */
export interface CommentsAnchoredArgs {
	version: number;
	reports: AnchorReport[];
}

/** The body of the POST that changes the text of a pending comment. */
export interface CommentEditArgs {
	text: string;
}

/** The body of the POST that sends all pending comments of the artifact as one batch. `version` is the version that the page shows. */
export interface CommentSubmitArgs {
	version: number;
	note: string;
}

/** The data of one `comments` frame of the stream of the comments route. The page reads the list again. */
export interface CommentChange {
	artifact_id: string;
	comment: string;
	state: CommentState;
	revision: number;
}

/** One pin on the page: a thread and its anchor. `n` is the version of the anchor, `num` the number of the thread in the tray, and `match` the stored row of the anchor in the version on screen. */
export interface Pin {
	id: string;
	n: number;
	num: number;
	state: CommentState;
	anchor: Anchor;
	match?: AnchorMatch;
}

export interface CommentsListArgs {
	version?: number;
	state?: CommentState;
	/** Ask for the threads of each version, newest first. Each one has its `match`. */
	all_versions?: boolean;
}
/** The result of `comments.list`, and the list of the comments route of the host page. `batches` are the batches that have open comments, oldest first. */
export interface CommentsListResult {
	comments: CommentRecord[];
	batches?: Batch[];
}
export interface CommentsAddArgs {
	anchor: Anchor;
	text: string;
	parent_id?: string;
	send?: boolean;
}

export interface AssetInfo {
	path: string;
	name: string;
	mime: string;
	bytes: number;
}
export interface AssetsPutArgs {
	name: string;
	mime: string;
	content_base64: string;
}

export interface UserInfo {
	name: string;
	role: "owner" | "viewer" | "admin" | "member" | "guest";
	person?: string;
	guest?: boolean;
}

export interface DownloadsSaveArgs {
	name: string;
	mime: string;
	content_base64: string;
}

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface PageLogLine {
	ts: string;
	level: LogLevel;
	event: string;
	msg?: string;
	trace?: string;
	err?: string;
	stack?: string;
	url?: string;
	fields?: Record<string, unknown>;
}

/** The capability, the method and the args of one request. */
export type CallRequest =
	| { capability: "connectors"; method: "call"; args: ConnectorsCallArgs }
	| { capability: "connectors"; method: "list" }
	| { capability: "db"; method: "get"; args: DbKeyArgs }
	| { capability: "db"; method: "put"; args: DbPutArgs }
	| { capability: "db"; method: "list"; args: DbListArgs }
	| { capability: "db"; method: "delete"; args: DbKeyArgs }
	| { capability: "ask"; method: "ask"; args: AskArgs }
	| { capability: "data"; method: "list" }
	| { capability: "data"; method: "refresh"; args: DataRefreshArgs }
	| { capability: "data"; method: "append"; args: DataAppendArgs }
	| { capability: "downloads"; method: "save"; args: DownloadsSaveArgs }
	| { capability: "assets"; method: "put"; args: AssetsPutArgs }
	| { capability: "assets"; method: "list" }
	| { capability: "comments"; method: "list"; args: CommentsListArgs }
	| { capability: "comments"; method: "add"; args: CommentsAddArgs }
	| { capability: "user"; method: "get" }
	| { capability: "chat"; method: "chat.options" | "chat.threads" }
	| { capability: "chat"; method: "chat.open"; args: ChatOpen }
	| { capability: "chat"; method: "chat.send"; args: ChatSendArgs }
	| { capability: "chat"; method: "chat.interrupt" | "chat.close"; args: { thread: string } }
	| { capability: "chat"; method: "chat.answer"; args: ChatAnswerArgs }
	| { capability: "chat"; method: "chat.history"; args: ChatHistoryArgs }
	| { capability: "chat"; method: "chat.attach"; args: ChatAttachArgs }
	| { capability: "chat"; method: "chat.page_result"; args: ChatPageResultArgs }
	| { capability: "log"; method: "log.write"; args: { lines: PageLogLine[] } };

// Encode

export function encodeHello(runtime: string): HelloFrame {
	return { v: PROTOCOL, type: "hello", runtime };
}

export function encode(req: CallRequest, id: string): RequestFrame {
	const frame: RequestFrame = {
		v: PROTOCOL,
		type: "request",
		id,
		capability: req.capability,
		method: req.method,
	};
	if ("args" in req) frame.args = req.args;
	return frame;
}

export function encodeCancel(id: string): CancelFrame {
	return { v: PROTOCOL, type: "cancel", id };
}

export function encodeEvent<N extends PageEventName>(name: N, data: PageEventData[N]): EventFrame;
export function encodeEvent<N extends HostEventName>(name: N, data: HostEventData[N]): EventFrame;
export function encodeEvent(name: string, data: unknown): EventFrame {
	return { v: PROTOCOL, type: "event", name, data };
}

// Decode

function isRecord(x: unknown): x is Record<string, unknown> {
	return typeof x === "object" && x !== null && !Array.isArray(x);
}

/** Returns null for a foreign protocol, an unknown type, or a malformed frame. */
export function decode(msg: unknown): Inbound | null {
	if (!isRecord(msg) || msg.v !== PROTOCOL) return null;
	switch (msg.type) {
		case "ready":
			return isRecord(msg.artifact) && Array.isArray(msg.capabilities)
				? (msg as unknown as ReadyFrame)
				: null;
		case "response":
			return typeof msg.id === "string" ? (msg as unknown as ResponseFrame) : null;
		case "error":
			return typeof msg.id === "string" &&
				isRecord(msg.error) &&
				typeof msg.error.code === "string" &&
				typeof msg.error.message === "string"
				? (msg as unknown as ErrorFrame)
				: null;
		case "event":
			return typeof msg.name === "string" ? (msg as unknown as EventFrame) : null;
		default:
			return null;
	}
}

// The records of an app. See "App records" in contract/CONTRACT.md.

export interface RecordItem {
	id: string;
	type: string;
	revision: number;
	created_at: string;
	updated_at: string;
	title: string;
	fields: Record<string, unknown>;
}

export interface RecordPage {
	items: RecordItem[];
	next_cursor?: string;
	total?: number;
}

export interface RecordWrite {
	fields: Record<string, unknown>;
	id?: string;
	if_revision?: number;
}

export interface RecordRemoved {
	id: string;
	removed: boolean;
}

export interface RecordFieldInfo {
	name: string;
	label: string;
	type: string;
	required: boolean;
	unit?: string;
	currency?: string;
	options?: string[];
	to?: string;
	on_remove?: string;
	max?: number;
	min?: number;
	decimals?: number;
	/** The upload limit of an image or a file. */
	max_mb?: number;
	/** The kinds of a file: image, pdf, text, csv, json, zip, audio, video. */
	accept?: string[];
}

export interface RecordTypeInfo {
	name: string;
	label: string;
	title: string;
	sort: string;
	count: number;
	fields: RecordFieldInfo[];
}

export interface RecordTypes {
	app_version: number;
	types: RecordTypeInfo[];
}

export interface RecordGroup {
	key: Record<string, unknown>;
	values: Record<string, unknown>;
}

export interface RecordAggregate {
	groups: RecordGroup[];
	truncated: boolean;
}

export interface LiveFrame {
	v: typeof PROTOCOL;
	type: "hello" | "change" | "resync";
	app_version?: number;
	seq: number;
	record?: string;
	id?: string;
	action?: "added" | "changed" | "removed";
	revision?: number;
}

// The chat of an app. See "App chat" in contract/CONTRACT.md.

/** The path of the stream of a thread, below the address of the app. */
export const CHAT_STREAM_PATH = "_trebi/chat";
/** The SSE event of each frame of the stream. */
export const CHAT_FRAME_EVENT = "chat";

export interface ChatOption {
	harness: string;
	label: string;
	status: "ready" | "not_installed" | "login_required" | "not_configured" | "unsupported";
	models: string[];
	efforts: string[];
}

export interface ChatChoice {
	harness: string;
	model?: string;
	effort?: string;
}

export interface ChatOptions {
	options: ChatOption[];
	default?: ChatChoice;
	/** An agent sets the choice. */
	fixed?: boolean;
	tools: "none" | "read" | "change";
}

export interface ChatOpen {
	thread?: string;
	harness?: string;
	model?: string;
	effort?: string;
	title?: string;
}

export interface ChatThread {
	thread: string;
	title: string;
	harness: string;
	model?: string;
	effort?: string;
	status: string;
	updated_at: string;
}

export interface ChatSendArgs {
	thread: string;
	text: string;
	data?: unknown;
	idempotency_key?: string;
}

export interface ChatSendResult {
	turn: number;
	delivery: "prompted" | "steered" | "held" | "";
}

export interface ChatAnswerArgs {
	thread: string;
	permission_id: string;
	decision: "allow_once" | "deny";
}

export type JsonSchema = Record<string, unknown>;

export interface PageActionDef {
	name: string;
	title: string;
	description?: string;
	input?: JsonSchema;
}

export interface ChatAttachArgs {
	thread: string;
	actions: PageActionDef[];
	view?: string;
}

export interface ChatAttachResult {
	attach_id: string;
}

export interface PageCall {
	call_id: string;
	attach_id: string;
	name: string;
	input?: unknown;
}

export interface ChatPageResultArgs {
	thread: string;
	call_id: string;
	ok: boolean;
	output?: unknown;
	error?: string;
	undo?: boolean;
}

export interface ChatHistoryArgs {
	thread: string;
	after?: number;
	limit?: number;
}

export interface ChatHistoryResult {
	frames: ChatFrame[];
	next: number;
}

export interface ChatFrame {
	/** 0 for a frame that is live only. */
	seq: number;
	type:
		| "user"
		| "assistant"
		| "tool"
		| "permission"
		| "answer"
		| "usage"
		| "result"
		| "error"
		| "status"
		| "page_action";
	turn?: number;
	at?: string;
	text?: string;
	delta?: boolean;
	tool?: ChatTool;
	permission?: ChatPermission;
	answer?: ChatAnswer;
	usage?: ChatUsage;
	result?: ChatResult;
	error?: ChatErrorInfo;
	status?: string;
	page_call?: PageCall;
}

export interface ChatTool {
	id: string;
	name: string;
	label?: string;
	status: string;
	kind?: "record" | "api" | "tool" | "page";
	effect?: "read" | "write" | "destructive" | "view";
	input?: unknown;
	output?: string;
}

export interface ChatPermission {
	id: string;
	tool: string;
	label?: string;
	question: string;
	options: string[];
}

export interface ChatAnswer {
	permission_id: string;
	decision: "allow_once" | "deny";
	by: string;
}

export interface ChatUsage {
	input: number;
	output: number;
	model?: string;
}

export interface ChatResult {
	subtype: string;
	is_error: boolean;
}

export interface ChatErrorInfo {
	code: string;
	message: string;
}
