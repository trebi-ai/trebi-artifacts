import { appBase, type Bridge } from "./bridge";
import type { log } from "./log";
import {
	type AskResult,
	type AssetInfo,
	type CallResult,
	type CapabilityName,
	CHAT_FRAME_EVENT,
	CHAT_STREAM_PATH,
	type ChatAttachResult,
	type ChatFrame,
	type ChatHistoryResult,
	type ChatOpen,
	type ChatOptions,
	type ChatSendResult,
	type ChatThread,
	type CommentRecord,
	type CommentsAddArgs,
	type CommentsListArgs,
	type DatasetInfo,
	type DatasetVersion,
	type DbListResult,
	type DbRecord,
	type Display,
	type PageActionDef,
	type PageCall,
	type UserInfo,
} from "./protocol";

/** The read side of data. `src/data` supplies it. Reads use the content link, not the bridge. */
export interface DataReader {
	index(dataset: string): Promise<unknown>;
	rows(dataset: string, query?: unknown): Promise<unknown>;
}

export interface DataCap extends DataReader {
	list(): Promise<DatasetInfo[]>;
	refresh(dataset: string, inputs?: Record<string, string>): Promise<DatasetVersion>;
	append(dataset: string, columns: string[], rows: string[][]): Promise<DatasetVersion>;
}

export interface ConnectorsCap {
	call(
		connection: string,
		operation: string,
		input?: Record<string, unknown>,
		opts?: { display?: Display; saveAs?: string },
	): Promise<CallResult>;
}

export interface DbCap {
	get(collection: string, key: string): Promise<DbRecord | null>;
	put(collection: string, key: string, doc: unknown, ifRevision?: number): Promise<DbRecord>;
	list(collection: string, q?: { after?: string; limit?: number }): Promise<DbListResult>;
	delete(collection: string, key: string): Promise<boolean>;
}

export interface AskCap {
	ask(prompt: string, o?: { data?: unknown; json?: boolean }): Promise<AskResult>;
}

export interface ChatFollowOptions {
	after?: number;
	onFrame(f: ChatFrame): void;
	onState?(s: "open" | "retry" | "closed"): void;
}

export interface ChatAttachOptions {
	actions: PageActionDef[];
	view?: string;
	onCall(c: PageCall): Promise<{ output?: unknown; undo?: () => void }>;
}

export interface ChatCap {
	options(): Promise<ChatOptions>;
	open(o?: ChatOpen): Promise<ChatThread>;
	send(thread: string, text: string, o?: { data?: unknown; key?: string }): Promise<ChatSendResult>;
	interrupt(thread: string): Promise<void>;
	answer(thread: string, permissionId: string, decision: "allow_once" | "deny"): Promise<void>;
	threads(): Promise<ChatThread[]>;
	history(thread: string, o?: { after?: number; limit?: number }): Promise<ChatHistoryResult>;
	close(thread: string): Promise<void>;
	/** Follows the live frames of a thread. It returns a function that stops. */
	follow(thread: string, o: ChatFollowOptions): () => void;
	/**
	 * Lets the AI of a thread run the actions of the page. Call it again for a new view. It
	 * returns a function that stops.
	 */
	attach(thread: string, o: ChatAttachOptions): () => void;
}

export interface DownloadsCap {
	save(name: string, data: Blob | ArrayBuffer | string, mime?: string): Promise<void>;
}

export interface AssetsCap {
	put(name: string, data: Blob | ArrayBuffer, mime?: string): Promise<string>;
	list(): Promise<AssetInfo[]>;
}

export interface CommentsCap {
	list(q?: CommentsListArgs): Promise<CommentRecord[]>;
	add(c: CommentsAddArgs): Promise<CommentRecord>;
}

export interface UserCap {
	get(): Promise<UserInfo>;
}

export interface Capabilities {
	data: DataCap;
	connectors: ConnectorsCap;
	db: DbCap;
	ask: AskCap;
	downloads: DownloadsCap;
	assets: AssetsCap;
	comments: CommentsCap;
	user: UserCap;
	chat: ChatCap;
	log: typeof log;
}

export type { CapabilityName };

const noReader: DataReader = {
	index: () => Promise.reject(new Error("the data reader is not loaded")),
	rows: () => Promise.reject(new Error("the data reader is not loaded")),
};

export class BridgeData implements DataCap {
	constructor(
		private readonly bridge: Bridge,
		private readonly reader: DataReader = noReader,
	) {}

	index(dataset: string) {
		return this.reader.index(dataset);
	}

	rows(dataset: string, query?: unknown) {
		return this.reader.rows(dataset, query);
	}

	async list() {
		const r = await this.bridge.request<{ datasets: DatasetInfo[] }>({
			capability: "data",
			method: "list",
		});
		return r.datasets;
	}

	refresh(dataset: string, inputs?: Record<string, string>) {
		return this.bridge.request<DatasetVersion>({
			capability: "data",
			method: "refresh",
			args: { dataset, inputs },
		});
	}

	append(dataset: string, columns: string[], rows: string[][]) {
		return this.bridge.request<DatasetVersion>({
			capability: "data",
			method: "append",
			args: { dataset, columns, rows },
		});
	}
}

export class BridgeConnectors implements ConnectorsCap {
	constructor(private readonly bridge: Bridge) {}

	call(
		connection: string,
		operation: string,
		input?: Record<string, unknown>,
		opts?: { display?: Display; saveAs?: string },
	) {
		return this.bridge.request<CallResult>({
			capability: "connectors",
			method: "call",
			args: { connection, operation, input, save_as: opts?.saveAs, display: opts?.display },
		});
	}
}

export class BridgeDb implements DbCap {
	constructor(private readonly bridge: Bridge) {}

	async get(collection: string, key: string) {
		const r = await this.bridge.request<{ record: DbRecord | null }>({
			capability: "db",
			method: "get",
			args: { collection, key },
		});
		return r.record;
	}

	put(collection: string, key: string, doc: unknown, ifRevision?: number) {
		return this.bridge.request<DbRecord>({
			capability: "db",
			method: "put",
			args: { collection, key, doc, if_revision: ifRevision },
		});
	}

	list(collection: string, q: { after?: string; limit?: number } = {}) {
		return this.bridge.request<DbListResult>({
			capability: "db",
			method: "list",
			args: { collection, ...q },
		});
	}

	async delete(collection: string, key: string) {
		const r = await this.bridge.request<{ deleted: boolean }>({
			capability: "db",
			method: "delete",
			args: { collection, key },
		});
		return r.deleted;
	}
}

export class BridgeAsk implements AskCap {
	constructor(private readonly bridge: Bridge) {}

	ask(prompt: string, o: { data?: unknown; json?: boolean } = {}) {
		return this.bridge.request<AskResult>({
			capability: "ask",
			method: "ask",
			args: { prompt, data: o.data, format: o.json ? "json" : "text" },
		});
	}
}

/** The waits before a new stream. The last one repeats. */
const STREAM_WAITS = [1000, 2000, 4000, 8000, 15_000];
/** The frames that show a turn in progress. `result` and `error` end it. */
const TURN_FRAMES = new Set(["user", "assistant", "tool", "permission", "page_action"]);

interface Attachment {
	o: ChatAttachOptions;
	/** Each id that Trebi gave this page. */
	ids: Set<string>;
	sent: Promise<void>;
	stop(): void;
}

// crypto.randomUUID needs https, and an app can be on plain http.
const randomKey = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16)).join("-");

export class BridgeChat implements ChatCap {
	readonly #attached = new Map<string, Attachment>();

	constructor(
		private readonly bridge: Bridge,
		private readonly base = appBase() ?? "",
	) {}

	options() {
		return this.bridge.request<ChatOptions>({ capability: "chat", method: "chat.options" });
	}

	open(o: ChatOpen = {}) {
		return this.bridge.request<ChatThread>({ capability: "chat", method: "chat.open", args: o });
	}

	send(thread: string, text: string, o: { data?: unknown; key?: string } = {}) {
		return this.bridge.request<ChatSendResult>({
			capability: "chat",
			method: "chat.send",
			args: { thread, text, data: o.data, idempotency_key: o.key ?? randomKey() },
		});
	}

	async interrupt(thread: string) {
		await this.bridge.request({ capability: "chat", method: "chat.interrupt", args: { thread } });
	}

	async answer(thread: string, permissionId: string, decision: "allow_once" | "deny") {
		await this.bridge.request({
			capability: "chat",
			method: "chat.answer",
			args: { thread, permission_id: permissionId, decision },
		});
	}

	async threads() {
		const r = await this.bridge.request<{ threads: ChatThread[] }>({
			capability: "chat",
			method: "chat.threads",
		});
		return r.threads;
	}

	history(thread: string, o: { after?: number; limit?: number } = {}) {
		return this.bridge.request<ChatHistoryResult>({
			capability: "chat",
			method: "chat.history",
			args: { thread, ...o },
		});
	}

	async close(thread: string) {
		await this.bridge.request({ capability: "chat", method: "chat.close", args: { thread } });
	}

	/** A hidden page with no turn in progress has no stream. */
	follow(thread: string, { after = 0, onFrame, onState }: ChatFollowOptions) {
		let source: EventSource | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let tries = 0;
		let last = after;
		let busy = false;
		let stopped = false;

		const resting = () => document.hidden && !busy;
		const drop = () => {
			clearTimeout(timer);
			source?.close();
			source = null;
		};
		const rest = () => {
			if (!source || !resting()) return;
			drop();
			onState?.("closed");
		};
		const open = () => {
			drop();
			if (stopped || resting()) return;
			const query = new URLSearchParams({ thread, after: String(last) });
			const es = new EventSource(`${this.base}${CHAT_STREAM_PATH}?${query}`);
			source = es;
			es.onopen = () => {
				tries = 0;
				onState?.("open");
			};
			es.addEventListener(CHAT_FRAME_EVENT, (e) => {
				if (source !== es) return;
				const f = JSON.parse((e as MessageEvent<string>).data) as ChatFrame;
				if (f.seq > 0) last = f.seq;
				if (TURN_FRAMES.has(f.type)) busy = true;
				else if (f.type === "result" || f.type === "error") busy = false;
				onFrame(f);
				rest();
			});
			es.onerror = () => {
				if (source !== es) return;
				drop();
				onState?.("retry");
				timer = setTimeout(open, STREAM_WAITS[Math.min(tries++, STREAM_WAITS.length - 1)]);
			};
		};
		const onVisibility = () => {
			if (document.hidden) rest();
			else if (!source) open();
		};

		document.addEventListener("visibilitychange", onVisibility);
		open();
		return () => {
			stopped = true;
			document.removeEventListener("visibilitychange", onVisibility);
			drop();
		};
	}

	// A second attach of a thread keeps the stream, so a new view replays nothing.
	attach(thread: string, o: ChatAttachOptions) {
		let a = this.#attached.get(thread);
		if (a) a.o = o;
		else {
			const next: Attachment = { o, ids: new Set(), sent: Promise.resolve(), stop: () => {} };
			this.#attached.set(thread, next);
			next.stop = this.follow(thread, {
				onFrame: (f) => {
					if (f.page_call) void this.#run(thread, next, f.page_call);
				},
			});
			a = next;
		}
		const current = a;
		const sent = this.bridge
			.request<ChatAttachResult>({
				capability: "chat",
				method: "chat.attach",
				args: { thread, actions: o.actions, view: o.view },
			})
			.then(
				(r) => void current.ids.add(r.attach_id),
				// A refusal also reaches the page at its next call of the thread.
				() => {},
			);
		current.sent = sent;
		return () => {
			// A newer attach owns the stream.
			if (current.sent !== sent || this.#attached.get(thread) !== current) return;
			current.stop();
			this.#attached.delete(thread);
		};
	}

	async #run(thread: string, a: Attachment, call: PageCall) {
		await a.sent;
		if (!a.ids.has(call.attach_id)) return;
		let result: { ok: boolean; output?: unknown; error?: string; undo?: boolean };
		try {
			const r = await a.o.onCall(call);
			result = { ok: true, output: r.output, undo: r.undo && true };
		} catch (err) {
			result = { ok: false, error: err instanceof Error ? err.message : String(err) };
		}
		await this.bridge
			.request({
				capability: "chat",
				method: "chat.page_result",
				args: { thread, call_id: call.call_id, ...result },
			})
			// Trebi stops the wait by itself.
			.catch(() => {});
	}
}

export class BridgeDownloads implements DownloadsCap {
	constructor(private readonly bridge: Bridge) {}

	async save(name: string, data: Blob | ArrayBuffer | string, mime = "application/octet-stream") {
		const bytes =
			typeof data === "string"
				? new TextEncoder().encode(data)
				: new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data);
		await this.bridge.request({
			capability: "downloads",
			method: "save",
			args: { name, mime, content_base64: toBase64(bytes) },
		});
	}
}

export class BridgeAssets implements AssetsCap {
	constructor(private readonly bridge: Bridge) {}

	async put(name: string, data: Blob | ArrayBuffer, mime = "application/octet-stream") {
		const bytes = new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data);
		const r = await this.bridge.request<{ path: string }>({
			capability: "assets",
			method: "put",
			args: { name, mime, content_base64: toBase64(bytes) },
		});
		return r.path;
	}

	async list() {
		const r = await this.bridge.request<{ assets: AssetInfo[] }>({
			capability: "assets",
			method: "list",
		});
		return r.assets;
	}
}

export class BridgeComments implements CommentsCap {
	constructor(private readonly bridge: Bridge) {}

	async list(q: CommentsListArgs = {}) {
		const r = await this.bridge.request<{ comments: CommentRecord[] }>({
			capability: "comments",
			method: "list",
			args: q,
		});
		return r.comments;
	}

	add(c: CommentsAddArgs) {
		return this.bridge.request<CommentRecord>({
			capability: "comments",
			method: "add",
			args: c,
		});
	}
}

export class BridgeUser implements UserCap {
	constructor(private readonly bridge: Bridge) {}

	get() {
		return this.bridge.request<UserInfo>({ capability: "user", method: "get" });
	}
}

function toBase64(bytes: Uint8Array): string {
	let bin = "";
	for (let i = 0; i < bytes.length; i += 0x8000) {
		bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(bin);
}
