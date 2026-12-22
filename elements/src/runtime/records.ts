// The records and the live changes of an app page. A lazy chunk: only a page that uses them loads it.
import { BridgeError, failure } from "./bridge";
import type {
	LiveFrame,
	RecordAggregate,
	RecordItem,
	RecordPage,
	RecordRemoved,
	RecordTypes,
	RecordWrite,
} from "./protocol";

export interface RecordFilter {
	field: string;
	op: "eq" | "ne" | "lt" | "lte" | "gt" | "gte" | "in" | "has" | "contains" | "empty";
	/** A list is for `in`. */
	value: string | number | boolean | string[];
}

export interface RecordQuery {
	where?: RecordFilter[];
	q?: string;
	/** A field name, with `-` for descending. */
	sort?: string[];
	limit?: number;
	cursor?: string;
	/** Adds `total` to the page. */
	count?: boolean;
}

export interface AggregateQuery {
	/** `field`, or `field:day|week|month|year`. */
	group?: string[];
	/** `count`, or `sum(f)`, `avg(f)`, `min(f)`, `max(f)`. */
	measure: string[];
	where?: RecordFilter[];
	q?: string;
	limit?: number;
}

export interface RecordsClient {
	list(q?: RecordQuery): Promise<RecordPage>;
	get(id: string): Promise<RecordItem>;
	add(fields: RecordWrite["fields"], opts?: { id?: string }): Promise<RecordItem>;
	change(
		id: string,
		fields: RecordWrite["fields"],
		opts?: { ifRevision?: number },
	): Promise<RecordItem>;
	remove(id: string, opts?: { ifRevision?: number }): Promise<RecordRemoved>;
	aggregate(q: AggregateQuery): Promise<RecordAggregate>;
}

export interface LiveOptions {
	/** The record types to watch. The default is all. */
	records?: string[];
	onChange(f: LiveFrame): void;
	/** The first frame of each socket. It names the version of the app. */
	onHello?(f: LiveFrame): void;
	/** The kept changes do not reach back far enough: read the records again. */
	onResync?(seq: number): void;
}

export interface LiveHandle {
	close(): void;
}

async function call<T>(url: string, method = "GET", body?: RecordWrite): Promise<T> {
	let status = 0;
	let answer: unknown = null;
	try {
		const res = await fetch(url, {
			method,
			headers: body && { "content-type": "application/json" },
			body: body && JSON.stringify(body),
		});
		status = res.status;
		answer = await res.json().catch(() => null);
	} catch {
		// Status 0: the route did not answer.
	}
	if (status >= 200 && status < 300 && answer !== null) return answer as T;
	const e = failure(status, answer);
	throw new BridgeError(e.code, e.message, e.details);
}

function search(params: URLSearchParams): string {
	const s = params.toString();
	return s ? `?${s}` : "";
}

function filters(q: RecordQuery | AggregateQuery): URLSearchParams {
	const p = new URLSearchParams();
	for (const { field, op, value } of q.where ?? []) {
		p.append("where", `${field}:${op}:${Array.isArray(value) ? value.join("|") : value}`);
	}
	if (q.q) p.set("q", q.q);
	if (q.limit !== undefined) p.set("limit", String(q.limit));
	return p;
}

const root = (base: string) => `${base}_trebi/records`;

const ifRevision = (revision: number | undefined) =>
	search(new URLSearchParams(revision === undefined ? {} : { if_revision: String(revision) }));

export function recordTypes(base: string): Promise<RecordTypes> {
	return call(root(base));
}

export function recordsClient(base: string, type: string): RecordsClient {
	const url = `${root(base)}/${encodeURIComponent(type)}`;
	const one = (id: string) => `${url}/${encodeURIComponent(id)}`;
	return {
		list(q = {}) {
			const p = filters(q);
			if (q.sort?.length) p.set("sort", q.sort.join(","));
			if (q.cursor) p.set("cursor", q.cursor);
			if (q.count) p.set("count", "1");
			return call(url + search(p));
		},
		get: (id) => call(one(id)),
		add: (fields, opts) => call(url, "POST", { fields, id: opts?.id }),
		change: (id, fields, opts) => call(one(id), "PATCH", { fields, if_revision: opts?.ifRevision }),
		remove: (id, opts) => call(one(id) + ifRevision(opts?.ifRevision), "DELETE"),
		aggregate(q) {
			const p = filters(q);
			for (const g of q.group ?? []) p.append("group", g);
			for (const m of q.measure) p.append("measure", m);
			return call(`${url}/aggregate${search(p)}`);
		},
	};
}

const MIN_WAIT = 500;
const MAX_WAIT = 30_000;
/** The close of a new version: the first wait is at random in this range. */
const NEW_VERSION = 1012;
const NEW_VERSION_WAIT = 3000;

/**
 * Opens the live socket of the app at base. A hidden page has no socket. Each new socket asks
 * for the changes after the last one that the page got.
 */
export function live(base: string, opts: LiveOptions): LiveHandle {
	let socket: WebSocket | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let tries = 0;
	let after: number | null = null;
	let closed = false;

	const open = () => {
		clearTimeout(timer);
		if (closed || socket || document.hidden) return;
		const p = new URLSearchParams();
		if (after !== null) p.set("after", String(after));
		if (opts.records?.length) p.set("records", opts.records.join(","));
		const scheme = location.protocol === "https:" ? "wss" : "ws";
		const ws = new WebSocket(`${scheme}://${location.host}${base}_trebi/live${search(p)}`);
		socket = ws;
		ws.onmessage = (e) => {
			const f = JSON.parse(e.data) as LiveFrame;
			if (f.type === "hello") {
				tries = 0;
				// A later hello is ahead of the changes that the server replays next.
				after ??= f.seq;
				opts.onHello?.(f);
				return;
			}
			after = f.seq;
			if (f.type === "change") opts.onChange(f);
			else if (f.type === "resync") opts.onResync?.(f.seq);
		};
		ws.onclose = (e) => {
			if (socket !== ws) return;
			socket = null;
			const wait =
				e.code === NEW_VERSION && tries === 0
					? MIN_WAIT + Math.random() * (NEW_VERSION_WAIT - MIN_WAIT)
					: Math.max(
							MIN_WAIT,
							Math.min(MAX_WAIT, MIN_WAIT * 2 ** tries) * (0.5 + Math.random() / 2),
						);
			tries++;
			timer = setTimeout(open, wait);
		};
	};
	const drop = () => {
		clearTimeout(timer);
		const ws = socket;
		socket = null;
		ws?.close(1000);
	};
	const onVisibility = () => (document.hidden ? drop() : open());

	document.addEventListener("visibilitychange", onVisibility);
	open();
	return {
		close() {
			closed = true;
			document.removeEventListener("visibilitychange", onVisibility);
			drop();
		},
	};
}
