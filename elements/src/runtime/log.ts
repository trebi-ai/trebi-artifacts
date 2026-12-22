// The log of an app page: the calls of the page, its errors, and its failed calls.
import type { Bridge } from "./bridge";
import { type LogLevel, MAX_LOG_LINE_BYTES, MAX_LOG_LINES, type PageLogLine } from "./protocol";

export type LogCall = (event: string, fields?: Record<string, unknown>) => void;

const SEND_EVERY_MS = 2000;
/** The lines of one page in one minute. */
const PER_MINUTE = 60;
const MAX_FIELDS_BYTES = 1024;
const SECRET = /password|secret|token|authorization|cookie|api[_-]?key/i;

let current: PageLog | null = null;

const call =
	(level: LogLevel): LogCall =>
	(event, fields) =>
		current?.write(level, event, fields);

/** It does nothing on a page that is not an app page. */
export const log: Record<LogLevel, LogCall> = {
	debug: call("debug"),
	info: call("info"),
	warn: call("warn"),
	error: call("error"),
};

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

/** A path with each id cut, so that a line names a route and not a record. */
function cutIds(path: string): string {
	return path
		.replace(/(_trebi\/records\/[^/]+\/)(?!aggregate$)[^/]+/, "$1:id")
		.split("/")
		.map((s) => (/^(\d+|(?=.*\d).{8,})$/.test(s) ? ":id" : s))
		.join("/");
}

/** The fields as the wire takes them: no secret, and at most 1 KiB. */
function clean(fields: Record<string, unknown>): Record<string, unknown> {
	try {
		const out = JSON.parse(
			JSON.stringify(fields, (k, v) => (SECRET.test(k) ? "‹hidden›" : v)),
		) as Record<string, unknown>;
		return bytes(out) > MAX_FIELDS_BYTES ? { cut: true } : out;
	} catch {
		return { unreadable: true };
	}
}

/** Cuts the long texts of a line until it fits. */
function shorten(line: PageLogLine): PageLogLine {
	for (const key of ["stack", "msg", "err", "url", "event"] as const) {
		let value = line[key];
		while (value && bytes(line) > MAX_LOG_LINE_BYTES) {
			value = value.slice(0, Math.floor(value.length * 0.75));
			line[key] = value;
		}
	}
	return line;
}

/** Takes the lines of one app page and sends them in batches through `log.write`. */
export class PageLog {
	#queue: PageLogLine[] = [];
	// When each line of the last minute came.
	readonly #times: number[] = [];
	#dropped = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;

	// base is /apps/<name>/.
	constructor(
		private readonly bridge: Bridge,
		private readonly base: string,
		private readonly win: Window & typeof globalThis = window,
	) {}

	/** Takes the calls of `log` and catches the failures. It returns a function that stops. */
	start(): () => void {
		const { win, bridge } = this;
		const onError = (e: ErrorEvent) => this.#fail(e.error ?? e.message);
		const onRejection = (e: PromiseRejectionEvent) => this.#fail(e.reason);
		const onVisibility = () => {
			if (win.document.hidden) this.#flush(true);
		};
		const real = win.fetch;
		const watched: typeof fetch = async (input, init) => {
			const path = this.#appPath(input);
			if (path === null) return real.call(win, input, init);
			const request = input instanceof win.Request ? input : undefined;
			const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
			try {
				const res = await real.call(win, input, init);
				if (res.status >= 500) {
					this.#fetchFail(method, path, res.status, res.headers.get("x-trebi-trace"));
				}
				return res;
			} catch (err) {
				// The page stopped the call itself.
				if (!(init?.signal ?? request?.signal)?.aborted) this.#fetchFail(method, path, 0, null);
				throw err;
			}
		};

		current = this;
		win.fetch = watched;
		win.addEventListener("error", onError);
		win.addEventListener("unhandledrejection", onRejection);
		win.document.addEventListener("visibilitychange", onVisibility);
		bridge.onFail = ({ capability, method }, { code, message, trace }) =>
			this.write("error", "bridge.fail", { msg: message, capability, method, code }, { trace });
		return () => {
			clearTimeout(this.#timer);
			if (current === this) current = null;
			win.fetch = real;
			win.removeEventListener("error", onError);
			win.removeEventListener("unhandledrejection", onRejection);
			win.document.removeEventListener("visibilitychange", onVisibility);
			bridge.onFail = undefined;
		};
	}

	write(
		level: LogLevel,
		event: string,
		fields: Record<string, unknown> = {},
		extra: Pick<PageLogLine, "trace" | "err" | "stack"> = {},
	): void {
		if (!this.#take()) {
			this.#dropped++;
			this.#schedule();
			return;
		}
		const { msg, ...rest } = fields;
		const line: PageLogLine = { ...this.#line(level, event), ...extra };
		if (typeof msg === "string") line.msg = msg;
		else if (msg !== undefined) rest.msg = msg;
		for (const [key, value] of Object.entries(rest)) {
			if (!(value instanceof this.win.Error)) continue;
			line.err = value.message;
			line.stack = value.stack;
			delete rest[key];
		}
		if (Object.keys(rest).length > 0) line.fields = clean(rest);
		this.#push(line);
	}

	#line(level: LogLevel, event: string): PageLogLine {
		const { pathname, hash } = this.win.location;
		const url = cutIds(pathname) + cutIds(hash.split("?")[0] ?? "");
		return { ts: new Date().toISOString(), level, event, url };
	}

	/** Counts one line against the limit of the minute. */
	#take(): boolean {
		const now = Date.now();
		while (this.#times.length > 0 && now - (this.#times[0] ?? now) >= 60_000) this.#times.shift();
		if (this.#times.length >= PER_MINUTE) return false;
		this.#times.push(now);
		return true;
	}

	#push(line: PageLogLine): void {
		this.#queue.push(shorten(line));
		if (this.#queue.length >= MAX_LOG_LINES) this.#flush();
		else this.#schedule();
	}

	#schedule(): void {
		this.#timer ??= setTimeout(() => this.#flush(), SEND_EVERY_MS);
	}

	#flush(keepalive = false): void {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		// The count of the lost lines goes when the minute has room again.
		if (this.#dropped > 0 && this.#take()) {
			const count = this.#dropped;
			this.#dropped = 0;
			this.#queue.push({ ...this.#line("warn", "log.dropped"), fields: { count } });
		}
		const lines = this.#queue.splice(0, MAX_LOG_LINES);
		if (lines.length > 0) void this.#send(lines, keepalive);
		if (this.#queue.length > 0 || this.#dropped > 0) this.#schedule();
	}

	async #send(lines: PageLogLine[], keepalive: boolean): Promise<void> {
		try {
			// An older Trebi takes no log.
			if (!(await this.bridge.connect()).capabilities.includes("log")) return;
			await this.bridge.request(
				{ capability: "log", method: "log.write", args: { lines } },
				{ keepalive },
			);
		} catch {
			// A failed send makes no line.
		}
	}

	#fail(reason: unknown): void {
		const error = reason instanceof this.win.Error ? reason : undefined;
		const err = error?.message ?? String(reason);
		this.write("error", "page.error", {}, { err, stack: error?.stack });
	}

	/** The path of a call to the app address, else null. The bridge reports its own calls. */
	#appPath(input: RequestInfo | URL): string | null {
		let url: URL;
		try {
			const href = input instanceof this.win.Request ? input.url : input;
			url = new URL(href, this.win.document.baseURI);
		} catch {
			return null;
		}
		const { origin } = this.win.location;
		if (url.origin !== origin || !url.pathname.startsWith(this.base)) return null;
		return url.pathname === `${this.base}_trebi/bridge` ? null : url.pathname;
	}

	#fetchFail(method: string, path: string, status: number, trace: string | null): void {
		this.write(
			"error",
			"fetch.fail",
			{ method, path: cutIds(path), status },
			{ trace: trace ?? undefined },
		);
	}
}
