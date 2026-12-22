// An in-memory stand-in for the records routes and the live socket of an app.
import type { RecordFieldInfo, RecordItem, RecordTypeInfo } from "../../src/runtime/protocol";
import { live, recordsClient, recordTypes } from "../../src/runtime/records";

const BASE = "/apps/garage/";

const field = (name: string, type: string, more: Partial<RecordFieldInfo> = {}) => ({
	name,
	label: "",
	type,
	required: false,
	...more,
});

const type = (name: string, label: string, title: string, fields: RecordFieldInfo[]) =>
	({ name, label, title, sort: "-created_at", count: 0, fields }) satisfies RecordTypeInfo;

export const TYPES: RecordTypeInfo[] = [
	type("car", "Cars", "name", [field("name", "text", { required: true })]),
	type("service", "Services", "kind", [
		field("kind", "choice", { required: true, options: ["Oil", "Tires", "Brakes"] }),
		field("car", "link", { label: "Car", to: "car" }),
		field("done_on", "date", { label: "Done on" }),
		field("cost", "money", { label: "Cost", currency: "BRL" }),
		field("odometer_km", "number", { label: "Odometer", unit: "km", decimals: 0, min: 0 }),
		field("note", "text", { label: "Note" }),
	]),
	type("thing", "Things", "text", [
		field("text", "text", { required: true }),
		field("long", "long_text"),
		field("amount", "number", { unit: "km" }),
		field("price", "money", { currency: "BRL" }),
		field("yen", "money", { currency: "JPY" }),
		field("day", "date"),
		field("at", "datetime"),
		field("took", "duration"),
		field("size", "choice", { options: ["S", "M", "L"] }),
		field("color", "choice", { options: ["Red", "Green", "Blue", "Black", "White"] }),
		field("done", "yes_no"),
		field("car", "link", { to: "car" }),
		field("labels", "tags"),
		field("marks", "tags", { options: ["New", "Used"] }),
		field("every", "repeat"),
		field("photo", "image"),
		field("paper", "file"),
	]),
];

export function record(
	of: string,
	id: string,
	fields: Record<string, unknown>,
	revision = 1,
	types = TYPES,
): RecordItem {
	const info = types.find((t) => t.name === of) as RecordTypeInfo;
	return {
		id,
		type: of,
		revision,
		created_at: "2026-12-20T10:00:00.000Z",
		updated_at: "2026-12-20T10:00:00.000Z",
		title: String(fields[info.title] ?? id),
		fields,
	};
}

type Write = { method: string; type: string; id?: string; body?: Record<string, unknown> };
type Reply = { status: number; body: unknown };

const error = (status: number, code: string, message: string, details?: unknown): Reply => ({
	status,
	body: { error: { code, message, details } },
});

export class RecordsServer {
	readonly items: Record<string, RecordItem[]> = {};
	readonly writes: Write[] = [];
	readonly lists: URLSearchParams[] = [];
	/** The answer of the next write, in place of the real one. */
	refuse: Reply | null = null;
	/** The files and the fast copies, which have no stand-in here. */
	route: ((url: URL, init?: RequestInit) => Response | null) | null = null;
	#sockets = new Set<FakeSocket>();
	#seq = 0;
	#types: RecordTypeInfo[] = TYPES;
	#real = { fetch: window.fetch, socket: window.WebSocket };

	/** Takes over fetch, the sockets, and the runtime of the page. */
	static start(records: RecordItem[] = [], types = TYPES): RecordsServer {
		const server = new RecordsServer();
		server.#types = types;
		for (const r of records) server.#of(r.type).push(r);
		window.fetch = (input, init) => {
			const url = new URL(String(input), location.href);
			const other = server.route?.(url, init);
			if (other) return Promise.resolve(other);
			if (!url.pathname.startsWith(`${BASE}_trebi/records`))
				return server.#real.fetch.call(window, input, init);
			const reply = server.#answer(url, init);
			return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }));
		};
		const sockets = server.#sockets;
		window.WebSocket = class extends FakeSocket {
			constructor() {
				super();
				sockets.add(this);
			}
		} as unknown as typeof WebSocket;
		(window as unknown as { trebi: unknown }).trebi = {
			records: (name: string) => recordsClient(BASE, name),
			recordTypes: () => recordTypes(BASE),
			live: (opts: Parameters<typeof live>[1]) => live(BASE, opts),
			onTheme: () => () => {},
		};
		return server;
	}

	stop(): void {
		window.fetch = this.#real.fetch;
		window.WebSocket = this.#real.socket;
	}

	/** Sends the live change of a record. */
	push(of: string, id: string, action: "added" | "changed" | "removed"): void {
		const frame = { type: "change", seq: ++this.#seq, record: of, id, action };
		for (const s of this.#sockets) s.onmessage?.({ data: JSON.stringify(frame) });
	}

	#of(type: string): RecordItem[] {
		this.items[type] ??= [];
		return this.items[type];
	}

	#answer(url: URL, init?: RequestInit): Reply {
		const [name, id] = url.pathname.split("/_trebi/records")[1]?.split("/").slice(1) ?? [];
		const method = init?.method ?? "GET";
		if (!name) return { status: 200, body: { app_version: 1, types: this.#types } };
		const all = this.#of(name);
		const at = all.findIndex((r) => r.id === id);
		if (method !== "GET") {
			const body = init?.body ? JSON.parse(String(init.body)) : undefined;
			this.writes.push({ method, type: name, id, body });
			if (this.refuse) {
				const reply = this.refuse;
				this.refuse = null;
				return reply;
			}
			if (method === "DELETE") {
				all.splice(at, 1);
				return { status: 200, body: { id, removed: true } };
			}
			const next = record(
				name,
				id ?? `rec_new${this.writes.length}`,
				{ ...all[at]?.fields, ...body.fields },
				(all[at]?.revision ?? 0) + 1,
				this.#types,
			);
			if (at < 0) all.push(next);
			else all[at] = next;
			return { status: at < 0 ? 201 : 200, body: next };
		}
		if (id === "aggregate") return this.#aggregate(all, url.searchParams);
		if (id)
			return at < 0 ? error(404, "not_found", "record not found") : { status: 200, body: all[at] };
		return this.#list(all, url.searchParams);
	}

	// Only count and sum, with a month bucket or none, and no filter.
	#aggregate(all: RecordItem[], p: URLSearchParams): Reply {
		this.lists.push(p);
		const group = p.getAll("group").map((g) => g.split(":"));
		const groups = new Map<string, { key: object; values: Record<string, number> }>();
		for (const r of all) {
			const key = Object.fromEntries(
				group.map(([f = "", unit]) => [f, String(r.fields[f]).slice(0, unit ? 7 : undefined)]),
			);
			const g = groups.get(JSON.stringify(key)) ?? { key, values: {} };
			for (const m of p.getAll("measure"))
				g.values[m] = (g.values[m] ?? 0) + (m === "count" ? 1 : Number(r.fields[m.slice(4, -1)]));
			groups.set(JSON.stringify(key), g);
		}
		return { status: 200, body: { groups: [...groups.values()], truncated: false } };
	}

	#list(all: RecordItem[], p: URLSearchParams): Reply {
		this.lists.push(p);
		let rows = all.filter((r) =>
			p.getAll("where").every((w) => {
				const [f = "", op, ...rest] = w.split(":");
				const value = String(f === "id" ? r.id : r.fields[f]);
				const want = rest.join(":");
				if (op === "gte") return value >= want;
				if (op === "lt") return value < want;
				return op === "in" ? want.split("|").includes(value) : value === want;
			}),
		);
		const q = p.get("q")?.toLowerCase();
		if (q) rows = rows.filter((r) => JSON.stringify(r.fields).toLowerCase().includes(q));
		const sort = p.get("sort")?.split(",")[0];
		if (sort) {
			const key = sort.replace(/^-/, "");
			const sign = sort.startsWith("-") ? -1 : 1;
			rows = [...rows].sort(
				(a, b) => String(a.fields[key]).localeCompare(String(b.fields[key])) * sign,
			);
		}
		const from = Number(p.get("cursor") ?? 0);
		const limit = Number(p.get("limit") ?? 50);
		return {
			status: 200,
			body: {
				items: rows.slice(from, from + limit),
				next_cursor: from + limit < rows.length ? String(from + limit) : undefined,
				total: p.get("count") ? rows.length : undefined,
			},
		};
	}
}

/** A socket that opens at once and sends only what the test pushes. */
class FakeSocket {
	onmessage: ((e: { data: string }) => void) | null = null;
	onclose: (() => void) | null = null;
	close(): void {}
}
