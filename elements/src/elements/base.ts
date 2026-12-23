import { TooManyRecords } from "../data/errors";
import type { RecordsStore } from "../data/records";
import { DataRegistry } from "../data/registry";
import type { DataSource } from "../data/store";
import type { RowSet, RowsQuery, Where } from "../data/types";

export type State = "loading" | "empty" | "error" | "offline" | "ready";

const BASE_STYLE = `
:host { display: block; min-width: 0; color: var(--t-foreground); font-family: var(--t-font-sans); font-size: 14px; }
:host([hidden]) { display: none; }
[part="state"] { display: none; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; text-align: center; font-size: 13px; color: var(--t-muted-foreground); min-height: 56px; }
:host([data-state="loading"]) [part="state"],
:host([data-state="empty"]) [part="state"],
:host([data-state="error"]) [part="state"],
:host([data-state="offline"]) [part="state"] { display: flex; }
:host([data-state="loading"]) [part="content"],
:host([data-state="empty"]) [part="content"],
:host([data-state="error"]) [part="content"],
:host([data-state="offline"]) [part="content"] { display: none; }
:host([data-state="error"]) [part="state"] { color: var(--t-fail); }
[part="skeleton"] { width: 100%; min-height: 24px; height: 100%; border-radius: var(--t-radius, 8px); background: var(--t-muted); animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.55; } }
@media (prefers-reduced-motion: reduce) { [part="skeleton"] { animation: none; } }
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; border: 1px solid var(--t-border-strong); background: var(--t-panel); border-radius: var(--t-radius, 8px); padding: 6px 12px; }
button:hover:not(:disabled) { background: var(--t-accent); }
button:disabled { cursor: default; opacity: 0.6; }
input, select { background: var(--t-background); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius, 8px); padding: 6px 8px; min-width: 0; }
:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
`;

export const messageOf = (err: unknown): string =>
	err instanceof Error ? err.message : String(err);

/** The state and the text of a failed load. A failed request alone does not say offline. */
export function failureOf(err: unknown): ["offline" | "error", string] {
	if (navigator.onLine === false) return ["offline", "You are offline"];
	return ["error", err instanceof TypeError ? "The page could not load its data." : messageOf(err)];
}

/** The time of the rows of a fast copy, when they are over a minute old. */
export function dataTime(rs: RowSet): string {
	if (!rs.copy || Date.now() - Date.parse(rs.asOf) < 60_000) return "";
	const time = new Date(rs.asOf).toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
	});
	return `Data as of ${time}`;
}

/** The rows of a query with no limit. A part of the rows gives a wrong figure. */
export function allRows(rs: RowSet): RowSet {
	if (rs.total !== undefined && rs.total > rs.rows.length) throw new TooManyRecords();
	return rs;
}

/** The part of the page that the element is in: the document or a shadow root. */
type Scope = Document | ShadowRoot;

/** The records code of an app page. A lazy chunk: only a page that uses records loads it. */
export const loadRecords = () => import("../data/records");

/** Stands for a RecordsStore until its chunk is there. */
class LazyRecords extends EventTarget implements DataSource {
	readonly server = { sort: true, search: true } as const;
	#store: Promise<RecordsStore> | null = null;

	constructor(
		private readonly from: { ownerDocument: Document },
		readonly name: string,
		private readonly where?: Where,
	) {
		super();
	}

	async query(q?: RowsQuery): Promise<RowSet> {
		this.#store ??= loadRecords().then(({ RecordsStore }) => {
			const store = RecordsStore.of(this.from, this.name, this.where);
			store.addEventListener("change", () => this.dispatchEvent(new Event("change")));
			return store;
		});
		return (await this.#store).query(q);
	}

	// A t-param does not filter records.
	setFilter(): void {}
	filters(): [] {
		return [];
	}
}

// Keyed by the runtime, which is one for each document.
const records = new WeakMap<object, Map<string, DataSource>>();

function recordsSource(doc: Document, type: string, where?: Where): DataSource {
	const owner = doc.defaultView?.trebi ?? doc;
	let sources = records.get(owner);
	if (!sources) {
		sources = new Map();
		records.set(owner, sources);
	}
	const key = JSON.stringify([type, where]);
	let source = sources.get(key);
	if (!source) {
		source = new LazyRecords({ ownerDocument: doc }, type, where);
		sources.set(key, source);
	}
	return source;
}

/**
 * The source that a name points to. With `record`, it is the records of that type. Else a
 * t-dataset or a t-query of the page with that name wins, and then a dataset of the page.
 */
export function resolveSource(
	from: Element,
	name: string,
	record?: { type: string; where?: Where },
): DataSource {
	if (record) return recordsSource(from.ownerDocument, record.type, record.where);
	const root = from.getRootNode() as Scope;
	const q = `[name="${name.replace(/["\\]/g, "\\$&")}"]`;
	const named = root.querySelector?.(`t-dataset${q}, t-query${q}`) as
		| (Element & { store?: DataSource })
		| null;
	if (named) {
		if (!named.store) customElements.upgrade(named);
		if (named.store) return named.store;
	}
	return DataRegistry.of(from.ownerDocument).store(name);
}

/**
 * An element with a shadow root and the four states: a skeleton while it loads, an empty
 * line, the text of the error, and offline. `load` runs after each change, once.
 */
export abstract class TElement extends HTMLElement {
	protected readonly shadow: ShadowRoot;
	protected readonly content: HTMLElement;
	protected readonly status: HTMLElement;
	#gen = 0;
	#queued = false;
	#source: DataSource | null = null;
	#follow = () => this.schedule();

	constructor(style = "") {
		super();
		this.shadow = this.attachShadow({ mode: "open" });
		const css = document.createElement("style");
		css.textContent = BASE_STYLE + style;
		this.status = document.createElement("div");
		this.status.setAttribute("part", "state");
		this.content = document.createElement("div");
		this.content.setAttribute("part", "content");
		this.shadow.append(css, this.status, this.content);
	}

	connectedCallback(): void {
		this.connected();
		this.schedule();
	}

	disconnectedCallback(): void {
		this.#gen++;
		this.follow(null);
		this.disconnected();
	}

	attributeChangedCallback(): void {
		if (this.isConnected) this.schedule();
	}

	protected connected(): void {}
	protected disconnected(): void {}

	/** The work of the element. It checks `current(gen)` after each await. */
	protected abstract load(gen: number): Promise<void>;

	/** Starts a new run. An older run stops at its next check. */
	protected next(): number {
		return ++this.#gen;
	}

	protected current(gen: number): boolean {
		return gen === this.#gen && this.isConnected;
	}

	/** Runs `load` once after the current task, whatever the count of signals. */
	schedule(): void {
		if (this.#queued) return;
		this.#queued = true;
		queueMicrotask(() => {
			this.#queued = false;
			void this.#run();
		});
	}

	async #run(): Promise<void> {
		const gen = this.next();
		try {
			await this.load(gen);
		} catch (err) {
			if (this.current(gen)) this.fail(err);
		}
	}

	protected fail(err: unknown): void {
		this.show(...failureOf(err));
	}

	protected show(state: State, message = ""): void {
		this.setAttribute("data-state", state);
		this.status.replaceChildren();
		this.status.removeAttribute("role");
		if (state === "loading") {
			const sk = document.createElement("div");
			sk.setAttribute("part", "skeleton");
			this.status.append(sk);
		} else if (state !== "ready") {
			const text = document.createElement("span");
			text.setAttribute("part", "message");
			text.textContent = message;
			this.status.append(text);
			if (state === "error") this.status.setAttribute("role", "alert");
		}
	}

	/** Runs `load` again when the source sends change. Null stops it. */
	protected follow(source: DataSource | null): void {
		if (source === this.#source) return;
		this.#source?.removeEventListener("change", this.#follow);
		this.#source = source;
		source?.addEventListener("change", this.#follow);
	}

	/** The source of the data attribute. The element follows its changes. */
	protected sourceOf(name: string | null): DataSource {
		const type = this.getAttribute("records");
		if (!type && !name)
			throw new Error("Set the data attribute to the name of a dataset or a query");
		const where = this.getAttribute("where");
		const s = resolveSource(
			this,
			name ?? "",
			type ? { type, where: where ? (JSON.parse(where) as Where) : undefined } : undefined,
		);
		this.follow(s);
		return s;
	}
}
