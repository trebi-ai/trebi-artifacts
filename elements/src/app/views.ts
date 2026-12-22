// The views page: the shell and one screen for each view of the app description.
import { loadRecords, type RecordRow } from "@trebi/elements";
import type { RecordsHub } from "../data/records";
import type { RecordTypeInfo } from "../runtime/protocol";
import { type CustomView, elementOf, type Kpi, type View, viewId } from "./compile";
import { type TApp, TToast } from "./index";
import { type Route, routeHref } from "./router";
import type { TRecord } from "./t-record";
import type { TSheet } from "./t-sheet";

export { type View, ViewError, viewId } from "./compile";

/** The config that Trebi puts into the page. */
export type ViewsConfig = { title: string; icon?: string; views: View[] };

const ICON: Record<View["type"], string> = {
	list: "list",
	gallery: "layout-grid",
	calendar: "calendar",
	board: "board",
	chart: "chart-column",
	form: "form",
	custom: "circle",
};

const STYLE = `
.trebi-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
.trebi-bar h2 { flex: 1; min-width: 0; margin: 0; font-size: 16px; overflow-wrap: anywhere; }
.trebi-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 16px; }
.trebi-error { color: var(--t-fail); }
t-table { --t-table-height: calc(100dvh - 200px); }
`;

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Record<string, string>,
	...children: (Node | string)[]
): HTMLElementTagNameMap[K];
function el(
	tag: string,
	attrs: Record<string, string>,
	...children: (Node | string)[]
): HTMLElement;
function el(
	tag: string,
	attrs: Record<string, string>,
	...children: (Node | string)[]
): HTMLElement {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
	node.append(...children);
	return node;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const fault = (heading: string, text: string) => el("t-empty", { heading, text });

/** The shell of one app: the screen of the view, the record pane, and the sheets. */
class Views {
	readonly app = el("t-app", {}) as TApp;
	readonly #main = el("div", {});
	readonly #detail = el("div", { slot: "detail", hidden: "" });
	readonly #add = el("t-action", { slot: "actions", icon: "plus", variant: "primary" }, "Add");
	readonly #form = el("t-sheet", {}) as TSheet;
	readonly #confirm = el("t-sheet", { heading: "Delete" }) as TSheet;
	readonly #views: Map<string, View>;
	#view: View | null = null;
	#shown = "";
	#editing = "";

	constructor(
		cfg: ViewsConfig,
		private readonly hub: RecordsHub,
	) {
		this.#views = new Map(cfg.views.map((v) => [viewId(v), v]));
		this.app.setAttribute("title", cfg.title);
		if (cfg.icon) this.app.setAttribute("icon", cfg.icon);
		const nav = [...this.#views].map(([id, v]) => ({
			id,
			label: v.name,
			icon: v.icon ?? ICON[v.type],
		}));
		this.app.setAttribute("nav", JSON.stringify(nav));
		this.app.append(this.#add, this.#main, this.#detail, this.#form, this.#confirm);
		this.app.addEventListener("route", () => void this.show());
		// A row of a screen opens in the detail pane.
		this.#main.addEventListener("open", (e) => {
			const { id, key } = (e as CustomEvent<{ id?: string; key?: string }>).detail;
			e.preventDefault();
			this.app.navigate({ id: id ?? key });
		});
		this.#form.addEventListener("close", (e) => {
			// The close of a route change needs no new route.
			if ((e as CustomEvent).detail?.reason !== "api") this.#back();
		});
	}

	async show(): Promise<void> {
		const route = this.app.route;
		const view = this.#views.get(route.view);
		if (view && view !== this.#view) {
			this.#view = view;
			this.#main.replaceChildren();
			const screen = await this.#screen(view);
			if (this.#view !== view) return;
			this.#main.replaceChildren(...screen);
		}
		const current = this.#view;
		this.#add.hidden = !current?.record || current.type === "form";
		if (current) this.#add.setAttribute("href", routeHref({ view: viewId(current), mode: "new" }));
		// A link to a record of a type with no view has the type in place of the view.
		const type = view ? view.record : route.view;
		await this.#showDetail(route, type);
		await this.#showForm(route, view, type);
	}

	async #screen(view: View): Promise<HTMLElement[]> {
		try {
			if (view.type === "custom") return [await this.#custom(view)];
			const type = await this.hub.type(view.record);
			const { tag, attrs } = elementOf(view, type);
			const node = el(tag, attrs);
			if (view.type === "form") {
				node.addEventListener("saved", (e) => this.#saved(e));
				return [node];
			}
			if (view.type !== "chart" || !view.kpis?.length) return [node];
			const tiles = view.kpis.map((k) => this.#kpi(view.record, type, { ...view.where }, k));
			return [el("div", { class: "trebi-tiles" }, ...tiles), node];
		} catch (err) {
			return [fault("This view did not load", message(err))];
		}
	}

	#kpi(record: string, type: RecordTypeInfo, where: object, kpi: Kpi): HTMLElement {
		const { where: more, ...rest } = kpi;
		const name = /\((\w+)\)/.exec(kpi.value)?.[1];
		const field = type.fields.find((f) => f.name === name);
		const all = { ...where, ...more };
		return el("t-kpi", {
			...(field?.type === "money" && { format: `money:${field.currency ?? "USD"}` }),
			...(rest as Record<string, string>),
			records: record,
			...(Object.keys(all).length > 0 && { where: JSON.stringify(all) }),
		});
	}

	async #custom(view: CustomView): Promise<HTMLElement> {
		const url = new URL(view.module, new URL(".", document.baseURI)).href;
		await import(/* @vite-ignore */ url);
		if (!customElements.get(view.element))
			throw new Error(`${view.module} does not define ${view.element}`);
		return Object.assign(el(view.element, {}), { records: this.hub, view });
	}

	/** The view that shows a type. A list wins. */
	#viewOf(type: string): string {
		const of = [...this.#views].filter(([, v]) => v.record === type && v.type !== "form");
		return (of.find(([, v]) => v.type === "list") ?? of[0])?.[0] ?? type;
	}

	async #showDetail(route: Route, type: string | undefined): Promise<void> {
		const { view, id } = route;
		if (!id || !type) {
			this.#shown = "";
			this.#detail.hidden = true;
			this.#detail.replaceChildren();
			return;
		}
		const key = `${type}/${id}`;
		if (key === this.#shown) return;
		this.#shown = key;
		const title = el("h2", {});
		const edit = el("t-action", { icon: "pencil", href: routeHref({ view, id, mode: "edit" }) });
		edit.append("Edit");
		const remove = el("t-action", { icon: "trash-2", variant: "danger" }, "Delete");
		const record = el("t-record", { records: type, "record-id": id }) as TRecord;
		record.linkHref = (to, toId) => routeHref({ view: this.#viewOf(to), id: toId });
		const actions = [edit, remove];
		for (const a of actions) a.hidden = true;
		record.addEventListener("load", () => {
			title.textContent = record.record?.title ?? "";
			for (const a of actions) a.hidden = false;
		});
		record.addEventListener("missing", () => {
			for (const a of actions) a.hidden = true;
		});
		remove.addEventListener("click", () => {
			if (record.record) this.#ask(type, record.record, remove);
		});
		this.#detail.replaceChildren(el("div", { class: "trebi-bar" }, title, edit, remove), record);
		this.#detail.hidden = false;
	}

	async #showForm(route: Route, view: View | undefined, type: string | undefined): Promise<void> {
		const { id, mode } = route;
		const key = mode && type ? `${type}/${id ?? ""}/${mode}` : "";
		if (key === this.#editing) return;
		this.#editing = key;
		this.#form.close();
		this.#form.replaceChildren();
		if (!key || !type) return;
		let heading: string;
		try {
			const info = await this.hub.type(type);
			heading = mode === "new" ? `Add to ${info.label}` : `Edit in ${info.label}`;
		} catch (err) {
			heading = message(err);
		}
		if (this.#editing !== key) return;
		const fields = view?.type === "form" ? view.fields : undefined;
		const form = el("t-record-form", {
			records: type,
			...(mode === "edit" && { "record-id": id as string }),
			...(fields && { fields: JSON.stringify(fields) }),
		});
		form.addEventListener("saved", (e) => {
			this.#saved(e);
			this.#back();
		});
		form.addEventListener("cancel", () => this.#back());
		this.#form.setAttribute("heading", heading);
		this.#form.append(form);
		this.#form.show();
	}

	#saved(e: Event): void {
		const { row } = (e as CustomEvent<{ row: RecordRow }>).detail;
		TToast.show(`Saved ${row.title}`, { tone: "good" });
	}

	/** Leaves the form: a new record goes back to the view, a change to the record. */
	#back(): void {
		const { view, id, mode, query } = this.app.route;
		if (mode) location.replace(routeHref({ view, id, query }));
	}

	#ask(type: string, row: RecordRow, opener: HTMLElement): void {
		const error = el("p", { role: "alert", class: "trebi-error" });
		const cancel = el("t-action", { slot: "footer" }, "Cancel");
		const ok = el("t-action", { slot: "footer", variant: "danger" }, "Delete");
		cancel.addEventListener("click", () => this.#confirm.close());
		ok.addEventListener("click", async () => {
			ok.setAttribute("disabled", "");
			try {
				await this.hub.client(type).remove(row.id, { ifRevision: row.revision });
				this.#confirm.close();
				TToast.show(`Deleted ${row.title}`);
				const { view, query } = this.app.route;
				location.replace(routeHref({ view, query }));
			} catch (err) {
				error.textContent = message(err);
				ok.removeAttribute("disabled");
			}
		});
		this.#confirm.replaceChildren(el("p", {}, `Delete ${row.title}?`), error, cancel, ok);
		this.#confirm.show(opener);
	}
}

/** Puts the shell and the screens of the config into root. */
export async function mountViews(
	root: HTMLElement,
	cfg: ViewsConfig,
	hub: RecordsHub,
): Promise<TApp> {
	const views = new Views(cfg, hub);
	root.replaceChildren(el("style", {}, STYLE), views.app);
	await views.show();
	return views.app;
}

/** Reads the config of the page and mounts it. A page with no config shows an error. */
export async function start(root: HTMLElement): Promise<void> {
	try {
		const text = root.ownerDocument.getElementById("trebi-app")?.textContent;
		const cfg = text ? (JSON.parse(text) as ViewsConfig) : null;
		if (!cfg?.views?.length) throw new Error("Trebi did not get the views of this app.");
		const { RecordsHub } = await loadRecords();
		await mountViews(root, cfg, RecordsHub.of(root.ownerDocument));
	} catch (err) {
		root.replaceChildren(fault("Nothing to show", message(err)));
	}
}

const page = document.getElementById("trebi-views");
if (page) void start(page);
