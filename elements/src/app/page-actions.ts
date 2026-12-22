// The built-in page actions of an app with t-app. They change only what the page shows.
import { actions, type PageActionSpec } from "@trebi/elements";
import type { Condition, Where } from "../data/types";
import type { JsonSchema, RecordTypeInfo } from "../runtime/protocol";
import { routeHref } from "./router";
import type { TApp } from "./t-app";
import type { TSheet } from "./t-sheet";

const LISTS = ":is(t-list, t-cards, t-table)[records]";
const OPS = ["eq", "in", "gte", "lt", "empty"];
const MARK_MS = 10_000;

type Filter = { where: Where; label: string };
type Filtered = { base: string | null; ai: Filter | null; chip?: HTMLElement };
type Clause = { field: string; op: string; value?: unknown };

/** Resolves when the built-in actions of the last t-app are defined. */
export let pageActionsReady: Promise<void> = Promise.resolve();

const oneOf = (what: string, got: unknown, allowed: string[]): string => {
	if (typeof got === "string" && allowed.includes(got)) return got;
	throw new Error(`Unknown ${what} "${String(got)}". Use one of: ${allowed.join(", ")}`);
};

const object = (properties: Record<string, unknown>, required: string[]): JsonSchema => ({
	type: "object",
	properties,
	required,
});

class PageActions {
	readonly #filtered = new WeakMap<Element, Filtered>();
	#form: TSheet | null = null;

	constructor(
		private readonly app: TApp,
		private readonly types: RecordTypeInfo[],
	) {}

	specs(): Record<string, PageActionSpec> {
		const views = { type: "string", enum: this.app.views.map((v) => v.id) };
		const names = this.types.map((t) => t.name);
		const type = { type: "string", enum: names };
		const fields = this.types
			.map((t) => `${t.name}: ${t.fields.map((f) => f.name).join(", ")}`)
			.join("; ");
		const open: PageActionSpec = {
			title: "Open a view",
			input: object({ view: views }, ["view"]),
			run: async (input) => {
				const { view } = input as { view: string };
				this.#view(view);
				const back = await this.#go(routeHref({ view }));
				open.undo = back;
				return { view };
			},
		};
		if (names.length === 0) return { open_view: open };

		const filter: PageActionSpec = {
			title: "Filter the list",
			description: `The fields of each type. ${fields}`,
			input: object(
				{
					view: views,
					where: {
						type: "array",
						items: object(
							{ field: { type: "string" }, op: { type: "string", enum: OPS }, value: {} },
							["field", "op"],
						),
					},
					label: { type: "string", description: "A short name of the filter" },
				},
				["where", "label"],
			),
			run: async (input) => {
				const { view, where, label } = input as { view?: string; where: Clause[]; label: string };
				if (view) {
					this.#view(view);
					if (view !== this.app.route.view) await this.#go(routeHref({ view }));
				}
				const list = await this.#list();
				const next = { where: this.#where(list.getAttribute("records") ?? "", where), label };
				const before = this.#filtered.get(list)?.ai ?? null;
				this.#filter(list, next);
				filter.undo = () => this.#filter(list, before);
				return { filtered: label };
			},
		};
		const record: PageActionSpec = {
			title: "Open a record",
			input: object({ type, id: { type: "string" } }, ["type", "id"]),
			run: async (input) => {
				const { type, id } = input as { type: string; id: string };
				oneOf("type", type, names);
				const found = await window.trebi?.records(type)?.get(id);
				const href = this.app.querySelector(`${LISTS}[records="${type}"][href^="#"]`);
				const view =
					this.app.views.find((v) => v.id === type || v.id === `${type}s`)?.id ??
					this.app.route.view;
				record.undo = await this.#go(
					href?.getAttribute("href")?.replaceAll("{id}", encodeURIComponent(id)) ??
						routeHref({ view, id }),
				);
				return { opened: found?.title ?? id };
			},
		};
		const form: PageActionSpec = {
			title: "Fill a form",
			description: `It does not save. The fields of each type. ${fields}`,
			input: object({ type, id: { type: "string" }, fields: { type: "object" } }, [
				"type",
				"fields",
			]),
			run: async (input) => {
				const { type, id, fields } = input as {
					type: string;
					id?: string;
					fields: Record<string, unknown>;
				};
				const info = this.#type(oneOf("type", type, names));
				const allowed = info.fields
					.filter((f) => f.type !== "image" && f.type !== "file")
					.map((f) => f.name);
				for (const name of Object.keys(fields)) oneOf("field", name, allowed);
				if (id) await window.trebi?.records(type)?.get(id);
				const sheet = this.#openForm(info, fields, id);
				form.undo = () => sheet.close();
				return { filled: Object.keys(fields), saved: false };
			},
		};
		const highlight: PageActionSpec = {
			title: "Highlight rows",
			input: object({ type, ids: { type: "array", items: { type: "string" } } }, ["type", "ids"]),
			run: async (input) => {
				const { type, ids } = input as { type: string; ids: string[] };
				oneOf("type", type, names);
				const list = await this.#list(type);
				const rows = await until(() => {
					const all = list.shadowRoot?.querySelectorAll<HTMLElement>("[data-row]") ?? [];
					const hit = [...all].filter((r) => ids.includes(r.dataset.row as string));
					return hit.length ? hit : null;
				});
				if (!rows) throw new Error("The open list has none of these records");
				// A style rule stays when the list draws its rows again.
				const style = document.createElement("style");
				const selectors = rows.map((r) => `[data-row="${CSS.escape(r.dataset.row as string)}"]`);
				style.textContent = `${selectors.join(",")} { outline: 2px solid var(--t-primary) !important; outline-offset: -2px; background: var(--t-accent-soft) !important; }`;
				list.shadowRoot?.append(style);
				setTimeout(() => style.remove(), MARK_MS);
				return { marked: rows.length };
			},
		};
		return { open_view: open, filter, open_record: record, fill_form: form, highlight };
	}

	#view(view: string): void {
		oneOf(
			"view",
			view,
			this.app.views.map((v) => v.id),
		);
	}

	#type(name: string): RecordTypeInfo {
		return this.types.find((t) => t.name === name) as RecordTypeInfo;
	}

	/** Goes to a route, and gives the way back. */
	async #go(hash: string): Promise<() => void> {
		const back = location.hash || routeHref({ view: this.app.route.view });
		if (hash !== location.hash) {
			const routed = new Promise((done) =>
				this.app.addEventListener("route", done, { once: true }),
			);
			location.hash = hash;
			await routed;
		}
		return () => {
			location.hash = back;
		};
	}

	/** The records list that the page shows now. */
	async #list(type?: string): Promise<HTMLElement> {
		const list = await until(() =>
			[...this.app.querySelectorAll<HTMLElement>(LISTS)].find(
				(l) => (!type || l.getAttribute("records") === type) && l.checkVisibility(),
			),
		);
		if (!list) throw new Error("This view has no list of these records. Open another view first");
		return list;
	}

	#where(type: string, clauses: Clause[]): Where {
		const allowed = [...this.#type(type).fields.map((f) => f.name), "created_at", "updated_at"];
		const where: Where = {};
		for (const { field, op, value } of clauses) {
			oneOf("field", field, allowed);
			oneOf("operator", op, OPS);
			if (op === "gte" || op === "lt")
				where[field] = { ...(where[field] as object), [op]: value } as Condition;
			else where[field] = op === "empty" ? null : (value as Condition);
		}
		return where;
	}

	/** Sets or removes the filter of the AI on a list, with its chip. */
	#filter(list: HTMLElement, ai: Filter | null): void {
		const state = this.#filtered.get(list) ?? { base: list.getAttribute("where"), ai };
		state.ai = ai;
		this.#filtered.set(list, state);
		state.chip?.remove();
		const value = ai
			? JSON.stringify({ ...JSON.parse(state.base ?? "{}"), ...ai.where })
			: state.base;
		if (value === null) list.removeAttribute("where");
		else list.setAttribute("where", value);
		if (!ai) return;
		state.chip = chip(ai.label, () => this.#filter(list, null));
		list.before(state.chip);
	}

	#openForm(type: RecordTypeInfo, fields: Record<string, unknown>, id?: string): TSheet {
		this.#form?.remove();
		const sheet = document.createElement("t-sheet") as TSheet;
		this.#form = sheet;
		sheet.setAttribute("heading", `${id ? "Change" : "Add"}: ${type.label}`);
		const note = document.createElement("p");
		note.textContent = "Filled by the AI. Check the values, then save.";
		note.style.cssText =
			"margin: 0 0 12px; font-size: 13px; font-weight: 600; color: var(--t-primary)";
		const form = document.createElement("t-record-form");
		form.setAttribute("records", type.name);
		if (id) form.setAttribute("record-id", id);
		form.setAttribute("values", JSON.stringify(fields));
		form.setAttribute("ai", "");
		for (const event of ["saved", "cancel"]) form.addEventListener(event, () => sheet.close());
		sheet.addEventListener("close", (e) => {
			if (e.target === sheet) sheet.remove();
		});
		sheet.append(note, form);
		document.body.append(sheet);
		sheet.show();
		return sheet;
	}

	dispose(): void {
		this.#form?.remove();
	}
}

/** The chip over a list that the AI filtered. */
function chip(label: string, remove: () => void): HTMLElement {
	const host = document.createElement("div");
	host.dataset.aiFilter = "";
	const root = host.attachShadow({ mode: "open" });
	const style = document.createElement("style");
	style.textContent = `
button { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; margin: 0 0 8px; padding: 4px 12px; font: 13px var(--t-font-sans); color: var(--t-foreground); background: var(--t-accent-soft); border: 1px solid var(--t-primary); border-radius: 999px; cursor: pointer; }
b { color: var(--t-primary); }
@media (max-width: 639px) { button { min-height: 44px; } }`;
	const button = document.createElement("button");
	button.type = "button";
	button.setAttribute("aria-label", `Remove the filter: ${label}`);
	const ai = document.createElement("b");
	ai.textContent = "AI";
	button.append(ai, label, "×");
	button.addEventListener("click", remove);
	root.append(style, button);
	return host;
}

/** Waits for a part that the page draws after a change of the route. */
async function until<T>(find: () => T | null | undefined): Promise<T | null> {
	for (let i = 0; i < 40; i++) {
		const found = find();
		if (found) return found;
		await new Promise((r) => setTimeout(r, 50));
	}
	return null;
}

/** Defines the built-in actions of an app shell. It returns a function that removes them. */
export function pageActions(app: TApp): () => void {
	let stopped = false;
	const undefine: (() => void)[] = [];
	let page: PageActions | null = null;
	pageActionsReady = (async () => {
		let types: RecordTypeInfo[] = [];
		try {
			types = (await window.trebi?.recordTypes?.())?.types ?? [];
		} catch {
			// A page with no records can still open its views.
		}
		if (stopped) return;
		page = new PageActions(app, types);
		for (const [name, spec] of Object.entries(page.specs())) {
			// An action of the page with the same name wins.
			try {
				undefine.push(actions.define(name, spec));
			} catch {}
		}
	})();
	return () => {
		stopped = true;
		page?.dispose();
		for (const fn of undefine) fn();
	};
}
