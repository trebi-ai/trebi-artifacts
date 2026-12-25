import {
	type CallRequest,
	decode,
	type ErrorBody,
	type ErrorFrame,
	encode,
	encodeCancel,
	encodeEvent,
	encodeHello,
	type HelloFrame,
	type HostEventData,
	type HostEventName,
	type PageEventData,
	type PageEventName,
	PROTOCOL,
	type ReadyFrame,
	type RequestFrame,
	type ResponseFrame,
} from "./protocol";

/** `no_host` and `timeout` come from the runtime. Any other code comes from the daemon. */
export class BridgeError extends Error {
	readonly code: string;
	readonly details?: Record<string, unknown>;
	/** The trace of the call in the log of an app. */
	readonly trace?: string;

	constructor(code: string, message: string, details?: Record<string, unknown>, trace?: string) {
		super(message);
		this.name = "BridgeError";
		this.code = code;
		this.details = details;
		this.trace = trace;
	}
}

/** A frame that answers a request. The line of an app page adds the trace of its answer. */
type Answer = (ResponseFrame | ErrorFrame) & { trace?: string };

interface Host {
	postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
}

/** The part of Window that the bridge uses. */
export interface BridgeWindow {
	parent: Host;
	addEventListener(type: "message", fn: (e: MessageEvent) => void): void;
	removeEventListener(type: "message", fn: (e: MessageEvent) => void): void;
}

export interface BridgeOptions {
	runtime?: string;
	/** How often the page repeats hello until the host answers. */
	helloEveryMs?: number;
}

export interface RequestOptions {
	transfer?: Transferable[];
	/** Without it, a request waits as long as the person needs for a dialog. */
	timeoutMs?: number;
	signal?: AbortSignal;
	/** The call of an app page goes on when the page closes. */
	keepalive?: boolean;
}

interface Pending {
	resolve(result: unknown): void;
	reject(err: unknown): void;
	done(): void;
}

type Listener = (data: never) => void;

const DEFAULT_RUNTIME = "trebi.js/1";
const CONNECT_TIMEOUT_MS = 3000;

/** The page side of trebi-artifact/1: one handshake, then requests and events. */
export class Bridge {
	readonly #win: BridgeWindow;
	readonly #runtime: string;
	readonly #helloEveryMs: number;
	readonly #line: Transport;
	readonly #pending = new Map<string, Pending>();
	readonly #listeners = new Map<string, Set<Listener>>();
	readonly #last = new Map<string, unknown>();
	#ready: ReadyFrame | null = null;
	#connecting: Promise<ReadyFrame> | null = null;
	#seq = 0;
	/** Takes each failed request, except the ones of the log itself. */
	onFail?: (req: CallRequest, err: BridgeError) => void;

	constructor(win: BridgeWindow = window as unknown as BridgeWindow, opts: BridgeOptions = {}) {
		this.#win = win;
		this.#runtime = opts.runtime ?? DEFAULT_RUNTIME;
		this.#helloEveryMs = opts.helloEveryMs ?? 250;
		// A page of an app is the top window: it calls the bridge of its app. Any other page has a host frame.
		const app = appBase();
		this.#line = app
			? new FetchTransport(app)
			: new MessageTransport(win, this.#onReady, this.#onEvent);
	}

	/** The ready frame, or null before the handshake ends. */
	get ready(): ReadyFrame | null {
		return this.#ready;
	}

	/** Sends hello until the host answers ready. Fails with no_host when nobody answers. */
	connect(timeoutMs: number = CONNECT_TIMEOUT_MS): Promise<ReadyFrame> {
		if (this.#ready) return Promise.resolve(this.#ready);
		this.#connecting ??= this.#dial(timeoutMs)
			.then((r) => {
				this.#ready = r;
				return r;
			})
			.finally(() => {
				this.#connecting = null;
			});
		return this.#connecting;
	}

	/** An error frame of the host refuses the page. Its error is then the failure of the handshake. */
	async #dial(timeoutMs: number): Promise<ReadyFrame> {
		const f = await this.#line.hello(encodeHello(this.#runtime), {
			timeoutMs,
			everyMs: this.#helloEveryMs,
		});
		if (f.type !== "ready") throw new BridgeError(f.error.code, f.error.message, f.error.details);
		return f;
	}

	async request<T>(req: CallRequest, opts: RequestOptions = {}): Promise<T> {
		try {
			return await this.#request<T>(req, opts);
		} catch (err) {
			if (err instanceof BridgeError && req.capability !== "log") this.onFail?.(req, err);
			throw err;
		}
	}

	async #request<T>(req: CallRequest, opts: RequestOptions): Promise<T> {
		await this.connect();
		const id = `r${++this.#seq}`;
		return new Promise<T>((resolve, reject) => {
			let timer: ReturnType<typeof setTimeout> | undefined;
			// The line stops the call when the page stops waiting for it.
			const stop = new AbortController();
			const onAbort = () => fail(opts.signal?.reason ?? new DOMException("Aborted", "AbortError"));
			const done = () => {
				clearTimeout(timer);
				opts.signal?.removeEventListener("abort", onAbort);
				this.#pending.delete(id);
			};
			const fail = (err: unknown) => {
				if (!this.#pending.has(id)) return;
				done();
				stop.abort();
				this.#line.post(encodeCancel(id));
				reject(err);
			};
			if (opts.signal?.aborted) {
				reject(opts.signal.reason ?? new DOMException("Aborted", "AbortError"));
				return;
			}
			this.#pending.set(id, { resolve: (r) => resolve(r as T), reject, done });
			opts.signal?.addEventListener("abort", onAbort);
			if (opts.timeoutMs !== undefined) {
				timer = setTimeout(
					() => fail(new BridgeError("timeout", `no answer in ${opts.timeoutMs} ms`)),
					opts.timeoutMs,
				);
			}
			const { transfer, keepalive } = opts;
			this.#line.send(encode(req, id), { transfer, keepalive, signal: stop.signal }).then(
				(f) => this.#answer(f),
				(err: unknown) => this.#settle(id, (p) => p.reject(err)),
			);
		});
	}

	/** Listens to an event of the host. It returns a function that stops the listener. */
	on<N extends HostEventName>(name: N, fn: (data: HostEventData[N]) => void): () => void {
		const set = this.#listeners.get(name) ?? new Set<Listener>();
		set.add(fn as Listener);
		this.#listeners.set(name, set);
		return () => set.delete(fn as Listener);
	}

	/** The newest data of an event, or undefined when none came. */
	last<N extends HostEventName>(name: N): HostEventData[N] | undefined {
		return this.#last.get(name) as HostEventData[N] | undefined;
	}

	/** Tells the host about the page. Nobody answers an event. */
	emit<N extends PageEventName>(name: N, data: PageEventData[N]): void {
		if (this.#win.parent === (this.#win as unknown)) return;
		this.#line.post(encodeEvent(name, data));
	}

	close(): void {
		this.#line.close();
		for (const p of [...this.#pending.values()]) {
			p.done();
			p.reject(new BridgeError("no_host", "the bridge is closed"));
		}
	}

	readonly #onReady = (r: ReadyFrame): void => {
		this.#ready = r;
	};

	readonly #onEvent = (name: string, data: unknown): void => {
		this.#last.set(name, data);
		for (const fn of this.#listeners.get(name) ?? []) (fn as (d: unknown) => void)(data);
	};

	#answer(f: Answer): void {
		this.#settle(f.id, (p) => {
			if (f.type === "response") p.resolve(f.result);
			else p.reject(new BridgeError(f.error.code, f.error.message, f.error.details, f.trace));
		});
	}

	#settle(id: string, fn: (p: Pending) => void): void {
		const p = this.#pending.get(id);
		if (!p) return;
		p.done();
		fn(p);
	}
}

/** How long the page repeats hello before it gives up. */
interface Handshake {
	timeoutMs: number;
	everyMs: number;
}

/** What goes with one request. */
interface SendOptions {
	transfer?: Transferable[];
	keepalive?: boolean;
	signal: AbortSignal;
}

/** The line between the page and its host. */
interface Transport {
	/**
	 * Opens the line with hello. It ends with the ready frame of the host, or with an error
	 * frame when the host refuses.
	 */
	hello(frame: HelloFrame, opts: Handshake): Promise<ReadyFrame | ErrorFrame>;
	/** Sends one request. It ends with the frame that answers it. */
	send(frame: RequestFrame, opts: SendOptions): Promise<Answer>;
	/** Sends a frame that nobody answers: an event or a cancel. */
	post(frame: unknown): void;
	close(): void;
}

/**
 * The line to a host that shows the page in a frame: postMessage to window.parent. The host
 * calls the daemon and posts each answer back. It also sends the events of its side.
 */
class MessageTransport implements Transport {
	readonly #win: BridgeWindow;
	readonly #onReady: (r: ReadyFrame) => void;
	readonly #onEvent: (name: string, data: unknown) => void;
	// Ends each request that the host did not answer yet, by id.
	readonly #waiting = new Map<string, (f: ResponseFrame | ErrorFrame) => void>();
	#open: ((r: ReadyFrame) => void) | null = null;

	constructor(
		win: BridgeWindow,
		onReady: (r: ReadyFrame) => void,
		onEvent: (name: string, data: unknown) => void,
	) {
		this.#win = win;
		this.#onReady = onReady;
		this.#onEvent = onEvent;
		win.addEventListener("message", this.#onMessage);
	}

	hello(frame: HelloFrame, { timeoutMs, everyMs }: Handshake): Promise<ReadyFrame> {
		if (this.#win.parent === (this.#win as unknown)) {
			return Promise.reject(new BridgeError("no_host", "the page has no host"));
		}
		return new Promise((resolve, reject) => {
			const timer = setInterval(() => this.post(frame), everyMs);
			const giveUp = setTimeout(() => {
				cleanup();
				reject(new BridgeError("no_host", "the host did not answer"));
			}, timeoutMs);
			const cleanup = () => {
				clearInterval(timer);
				clearTimeout(giveUp);
				this.#open = null;
			};
			this.#open = (r) => {
				cleanup();
				resolve(r);
			};
			this.post(frame);
		});
	}

	send(frame: RequestFrame, { transfer }: SendOptions): Promise<ResponseFrame | ErrorFrame> {
		return new Promise((resolve) => {
			this.#waiting.set(frame.id, resolve);
			this.#win.parent.postMessage(frame, "*", transfer);
		});
	}

	post(frame: unknown): void {
		this.#win.parent.postMessage(frame, "*");
	}

	close(): void {
		this.#win.removeEventListener("message", this.#onMessage);
		this.#waiting.clear();
	}

	readonly #onMessage = (e: MessageEvent): void => {
		if (e.source !== (this.#win.parent as unknown)) return;
		const f = decode(e.data);
		if (!f) return;
		switch (f.type) {
			case "ready":
				this.#onReady(f);
				this.#open?.(f);
				return;
			case "response":
			case "error": {
				const settle = this.#waiting.get(f.id);
				this.#waiting.delete(f.id);
				settle?.(f);
				return;
			}
			case "event":
				this.#onEvent(f.name, f.data);
		}
	};
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null;
}

/** The text of a field, or "" when it is not text. */
function text(v: unknown): string {
	return typeof v === "string" ? v : "";
}

/**
 * The failure of a call that got no frame. The code and the message come from the error
 * envelope. With no envelope, the status gives the code, as in the host page.
 */
export function failure(status: number, body: unknown): ErrorBody {
	const e = isRecord(body) && isRecord(body.error) ? body.error : {};
	const code =
		text(e.code) ||
		(status === 401 ? "unauthorized" : status === 429 ? "rate_limited" : "unavailable");
	const message =
		text(e.message) ||
		(status === 0 ? "The call did not reach the app." : `the bridge answered ${status}`);
	const details = isRecord(e.details) ? e.details : undefined;
	return details ? { code, message, details } : { code, message };
}

/** An error frame that the runtime makes. The host page makes the same frames for its frame. */
function errorFrame(id: string, { code, message, details }: ErrorBody): ErrorFrame {
	return {
		v: PROTOCOL,
		type: "error",
		id,
		error: details ? { code, message, details } : { code, message },
	};
}

const MAX_DOWNLOAD = 64 * 1024 * 1024;
/** The saves that a page makes in one minute before the next one must wait. */
const SAVE_LIMIT = 3;
const SAVE_WINDOW_MS = 60_000;

/** The size in bytes of a base64 text. */
function base64Size(b64: string): number {
	const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
	return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** A file name that is safe to save: no path parts, no control characters. The rule of the host page. */
function safeName(name: unknown): string {
	if (typeof name !== "string") return "download";
	// biome-ignore lint/suspicious/noControlCharactersInRegex: this removes them
	const clean = (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
	return /^\.*$/.test(clean) ? "download" : clean;
}

/**
 * Saves a file that the page made with a download link. The limits are the duties of a host.
 * No host can ask the person, so the page waits after three saves in one minute.
 */
function save(frame: RequestFrame, saves: number[]): ResponseFrame | ErrorFrame {
	const { id } = frame;
	const fail = (code: string, message: string, details?: Record<string, unknown>) =>
		errorFrame(id, details ? { code, message, details } : { code, message });
	if (frame.method !== "save") return fail("invalid", `downloads has no method ${frame.method}`);
	const args = isRecord(frame.args) ? frame.args : {};
	const b64 = typeof args.content_base64 === "string" ? args.content_base64 : null;
	if (b64 === null) {
		return fail("invalid", "content_base64 is required", {
			fields: [{ field: "content_base64", message: "is required" }],
		});
	}
	if (base64Size(b64) > MAX_DOWNLOAD) {
		return fail("too_large", "the file is over 64 MiB", { what: "download", limit: MAX_DOWNLOAD });
	}
	let bytes: Uint8Array;
	try {
		const raw = atob(b64);
		bytes = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	} catch {
		return fail("invalid", "content_base64 is not valid");
	}
	const now = Date.now();
	while (saves.length > 0 && now - (saves[0] ?? now) >= SAVE_WINDOW_MS) saves.shift();
	if (saves.length >= SAVE_LIMIT) {
		return fail("rate_limited", "this page saves too many files; wait a minute", {
			retry_after_ms: SAVE_WINDOW_MS - (now - (saves[0] ?? now)),
		});
	}
	saves.push(now);
	const mime = typeof args.mime === "string" ? args.mime : "application/octet-stream";
	const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: mime }));
	const a = document.createElement("a");
	a.href = url;
	a.download = safeName(args.name);
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
	return { v: PROTOCOL, type: "response", id, result: { name: a.download, bytes: bytes.length } };
}

/**
 * The line of an app page. Trebi serves the page at /apps/<name>/ as the top window, so no
 * host frame speaks for it. Each call goes to the bridge route of the app with fetch. The
 * route knows the person from the request, so the body has no cap.
 */
class FetchTransport implements Transport {
	readonly #url: string;
	// When each save of the last minute started.
	readonly #saves: number[] = [];

	// base is /apps/<name>/.
	constructor(base: string) {
		this.#url = `${base}_trebi/bridge`;
	}

	async hello(frame: HelloFrame): Promise<ReadyFrame | ErrorFrame> {
		const { status, body } = await this.#call({ hello: frame });
		if (status === 200 && isRecord(body) && body.type === "ready")
			return body as unknown as ReadyFrame;
		return errorFrame("", failure(status, body));
	}

	async send(frame: RequestFrame, { signal, keepalive }: SendOptions): Promise<Answer> {
		if (frame.capability === "downloads") return save(frame, this.#saves);
		const { status, body, trace } = await this.#call({ request: frame }, { signal, keepalive });
		if (status === 202) {
			const e = isRecord(body) && isRecord(body.error) ? body.error : {};
			const held = errorFrame(frame.id, {
				code: "held",
				message: text(e.message) || "The call is held.",
				...(isRecord(body) ? { details: body } : {}),
			});
			return { ...held, trace };
		}
		if (status === 200 && isRecord(body) && body.type === "response")
			return body as unknown as ResponseFrame;
		return { ...errorFrame(frame.id, failure(status, body)), trace };
	}

	post(): void {
		// No host listens to the events of the page.
	}

	close(): void {
		// The page ends each call itself.
	}

	/** Posts one call. Status 0 means that the route did not answer. */
	async #call(
		body: unknown,
		init: { signal?: AbortSignal; keepalive?: boolean } = {},
	): Promise<{ status: number; body: unknown; trace?: string }> {
		try {
			const res = await fetch(this.#url, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
				...init,
			});
			const trace = res.headers.get("x-trebi-trace") ?? undefined;
			return { status: res.status, body: await res.json().catch(() => null), trace };
		} catch {
			return { status: 0, body: null };
		}
	}
}

/**
 * The path of a page of an app: /apps/<name>/ and anything below it. The Trebi app
 * opens an app of a paired machine at /m/<machine>/apps/<name>/.
 */
const APP_PAGE = /^(?:\/m\/[^/]+)?\/apps\/[a-z0-9][a-z0-9-]*\//;

/** The base path of a page of an app, or null for any other page. */
export function appBase(): string | null {
	if (typeof location === "undefined") return null;
	return APP_PAGE.exec(location.pathname)?.[0] ?? null;
}
