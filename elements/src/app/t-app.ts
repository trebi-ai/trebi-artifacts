import { KitElement, TOUCH } from "./base";
import { icon } from "./icons";
import { pageActions } from "./page-actions";
import { parseRoute, type Route, routeHref } from "./router";
import { DESKTOP_MIN, PHONE_MAX, TABS_HEIGHT } from "./sizes";
import type { TSheet } from "./t-sheet";

type Item = { id: string; label: string; icon?: string };
type Mode = "light" | "dark";

/** The count of bottom tabs on a phone, with "More". */
const MAX_TABS = 5;

const STYLE = `
:host { position: fixed; inset: 0; background: var(--t-background); }
.frame { position: relative; display: flex; width: 100%; height: 100%; padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
[part="skip"] { position: absolute; z-index: 3; top: 8px; left: 8px; transform: translateY(-200%); }
[part="skip"]:focus-visible { transform: none; }
[part="nav"] { display: flex; flex-direction: column; flex: none; width: 80px; gap: 4px; padding: calc(8px + env(safe-area-inset-top)) 6px calc(8px + env(safe-area-inset-bottom)); overflow-y: auto; background: var(--t-panel); border-right: 1px solid var(--t-border); }
.brand { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; font-size: 15px; font-weight: 600; }
.brand span { display: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.items { display: flex; flex-direction: column; gap: 4px; }
[part="nav-item"] { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; min-height: 52px; padding: 4px 2px; font-size: 11px; line-height: 14px; text-decoration: none; color: var(--t-muted-foreground); background: none; border: 0; border-radius: var(--t-radius); }
[part="nav-item"] span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[part="nav-item"]:hover { background: var(--t-accent); color: var(--t-foreground); }
[part="nav-item"][aria-current] { background: var(--t-accent-soft); color: var(--t-foreground); font-weight: 600; }
[part="nav-item"]:focus-visible { outline-offset: -2px; }
.content { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
[part="header"] { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: calc(4px + env(safe-area-inset-top)) 16px 4px; border-bottom: 1px solid var(--t-border); }
h1 { flex: 1; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 20px; line-height: 28px; font-weight: 600; }
.actions { display: flex; align-items: center; gap: 8px; }
.theme { border-color: transparent; background: none; padding: 0; min-width: 44px; }
[part="main"] { flex: 1; min-height: 0; overflow: auto; padding: 16px; }
/* The heading takes the focus for a screen reader. It is not a control, so it has no ring. */
h1:focus { outline: none; }
[part="main"]:focus-visible { outline-offset: -2px; }
[part="detail"] { display: none; flex-direction: column; flex: 0 0 40%; min-width: 320px; min-height: 0; background: var(--t-panel); border-left: 1px solid var(--t-border); }
.frame[data-detail] [part="detail"] { display: flex; }
[part="back"] { display: none; }
.pane { flex: 1; min-height: 0; overflow: auto; padding: calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom)); }
.more { display: flex; flex-direction: column; gap: 4px; }
.more [part="nav-item"] { flex-direction: row; justify-content: flex-start; gap: 12px; min-height: 44px; padding: 8px 12px; font-size: 14px; }
@media (min-width: ${DESKTOP_MIN}px) {
	[part="nav"] { width: 220px; padding-left: 8px; padding-right: 8px; }
	.brand { justify-content: flex-start; padding: 0 8px; }
	.brand span { display: block; }
	.items [part="nav-item"] { flex-direction: row; justify-content: flex-start; gap: 10px; min-height: 36px; padding: 6px 10px; font-size: 13px; }
}
@media ${TOUCH} {
	.items [part="nav-item"] { min-height: 44px; }
}
@media (max-width: ${PHONE_MAX}px) {
	.frame { flex-direction: column; padding: 0; }
	.content { padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
	[part="nav"] { order: 1; width: auto; padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); overflow: visible; border-right: 0; border-top: 1px solid var(--t-border); }
	.brand { display: none; }
	.items { flex-direction: row; gap: 0; }
	.items [part="nav-item"] { flex: 1 1 0; min-height: ${TABS_HEIGHT - 1}px; }
	[part="detail"] { position: absolute; inset: 0; z-index: 2; min-width: 0; border: 0; background: var(--t-background); }
	[part="back"] { display: inline-flex; align-self: flex-start; margin: calc(4px + env(safe-area-inset-top)) 8px 0; border: 0; background: none; padding: 0 8px 0 4px; color: var(--t-primary); }
	.pane { padding-top: 8px; }
	.frame[data-detail] > [part="nav"], .frame[data-detail] > .content { visibility: hidden; }
}
`;

const el = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Record<string, string> = {},
	...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
	const node = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
	node.append(...children);
	return node;
};

/** The app shell: the navigation for three screen sizes, the header, and the detail pane. */
export class TApp extends KitElement {
	static observedAttributes = ["title", "icon", "nav", "theme"];
	readonly #brand = el("div", { class: "brand" });
	readonly #items = el("div", { class: "items" });
	readonly #nav = el("nav", { part: "nav", "aria-label": "Views" }, this.#brand, this.#items);
	readonly #heading = el("h1", { tabindex: "-1" });
	readonly #theme = el("button", { type: "button", class: "theme" });
	readonly #back = el("button", { type: "button", part: "back" }, icon("chevron-left"), "Back");
	readonly #slot = el("slot", { name: "detail" });
	readonly #more = el("div", { class: "more" });
	readonly #sheet = document.createElement("t-sheet") as TSheet;
	// An empty title stops the tooltip that the title attribute of the app would give.
	readonly #frame = el("div", { class: "frame", title: "" });
	readonly #phone = matchMedia(`(max-width: ${PHONE_MAX}px)`);
	readonly #light = matchMedia("(prefers-color-scheme: light)");
	#listen: AbortController | null = null;
	#undefine: (() => void) | null = null;
	#route: Route = parseRoute("");

	constructor() {
		super(STYLE);
		const skip = el("button", { type: "button", part: "skip" }, "Skip to content");
		const main = el("main", { part: "main", tabindex: "-1" }, el("slot"));
		const header = el(
			"header",
			{ part: "header" },
			this.#heading,
			el("div", { class: "actions" }, el("slot", { name: "actions" }), this.#theme),
		);
		const detail = el(
			"section",
			{ part: "detail", "aria-label": "Details" },
			this.#back,
			el("div", { class: "pane" }, this.#slot),
		);
		this.#sheet.setAttribute("heading", "More");
		this.#sheet.append(this.#more);
		this.#frame.append(
			skip,
			this.#nav,
			el("div", { class: "content" }, header, main),
			detail,
			this.#sheet,
		);
		this.root.append(this.#frame);
		skip.addEventListener("click", () => main.focus());
		this.#theme.addEventListener("click", () => this.toggleTheme());
		this.#back.addEventListener("click", () => this.#closeDetail());
		this.#slot.addEventListener("slotchange", () => this.#syncDetail());
		this.#more.addEventListener("click", () => this.#sheet.close());
		// A part in the detail slot can stay there and hide itself.
		new MutationObserver(() => this.#syncDetail()).observe(this, {
			subtree: true,
			attributeFilter: ["hidden"],
		});
	}

	get route(): Route {
		return this.#route;
	}

	get detailOpen(): boolean {
		return this.#frame.hasAttribute("data-detail");
	}

	navigate(to: Partial<Route>): void {
		location.hash = routeHref({ ...to, view: to.view ?? this.#route.view });
	}

	toggleTheme(): void {
		const mode: Mode = this.#mode() === "dark" ? "light" : "dark";
		localStorage.setItem(this.#key(), mode);
		this.#apply(mode);
		this.emit("theme", { mode });
	}

	connectedCallback(): void {
		this.#listen = new AbortController();
		const { signal } = this.#listen;
		window.addEventListener("hashchange", () => this.#go(), { signal });
		document.addEventListener("keydown", (e) => this.#escape(e), { signal });
		this.#phone.addEventListener("change", () => this.#renderNav(), { signal });
		this.#light.addEventListener("change", () => this.#markTheme(), { signal });
		this.#route = this.#read();
		this.#renderTheme();
		this.#renderNav();
		this.#syncDetail();
		this.#undefine = pageActions(this);
	}

	disconnectedCallback(): void {
		this.#listen?.abort();
		this.#undefine?.();
	}

	attributeChangedCallback(name: string): void {
		if (!this.isConnected) return;
		if (name === "theme") {
			this.#renderTheme();
			this.emit("theme", { mode: this.#mode() });
			return;
		}
		this.#route = this.#read();
		this.#renderNav();
	}

	/** The views of the navigation. */
	get views(): Item[] {
		return this.json<Item[]>("nav", []);
	}

	#read(): Route {
		const route = parseRoute(location.hash);
		route.view ||= this.views[0]?.id ?? "";
		return route;
	}

	#go(): void {
		// A hash such as #notes is a link inside the page, not a route.
		if (location.hash && !location.hash.startsWith("#/")) return;
		const was = this.#route;
		this.#route = this.#read();
		this.#markNav();
		this.emit("route", this.#route);
		this.#syncDetail();
		// A change of the query only is a filter. The focus stays in it.
		const { view, id, mode } = this.#route;
		if (view !== was.view || id !== was.id || mode !== was.mode) this.#focus();
	}

	/** Puts the focus on the main heading, or on Back when the detail covers it. */
	#focus(): void {
		if (this.detailOpen && this.#phone.matches) this.#back.focus();
		else this.#heading.focus();
	}

	#link(item: Item): HTMLAnchorElement {
		return el(
			"a",
			{ part: "nav-item", href: routeHref({ view: item.id }), "data-view": item.id },
			icon(item.icon ?? "circle"),
			el("span", {}, item.label),
		);
	}

	#renderNav(): void {
		const views = this.views;
		const over = this.#phone.matches && views.length > MAX_TABS;
		const shown = over ? views.slice(0, MAX_TABS - 1) : views;
		const name = this.getAttribute("icon");
		this.#brand.replaceChildren(...(name ? [icon(name)] : []), el("span", {}, this.title));
		this.#nav.hidden = views.length === 0;
		this.#items.replaceChildren(...shown.map((v) => this.#link(v)));
		this.#more.replaceChildren(
			...(over ? views.slice(shown.length) : []).map((v) => this.#link(v)),
		);
		if (over) {
			const more = el(
				"button",
				{ type: "button", part: "nav-item", "aria-haspopup": "dialog" },
				icon("more"),
				el("span", {}, "More"),
			);
			more.addEventListener("click", () => this.#sheet.show(more));
			this.#items.append(more);
		} else this.#sheet.close();
		this.#markNav();
	}

	#markNav(): void {
		const { view } = this.#route;
		for (const a of this.#frame.querySelectorAll<HTMLElement>("a[data-view]")) {
			if (a.dataset.view === view) a.setAttribute("aria-current", "page");
			else a.removeAttribute("aria-current");
		}
		const more = this.#items.querySelector("button");
		if (this.#more.querySelector("[aria-current]")) more?.setAttribute("aria-current", "true");
		else more?.removeAttribute("aria-current");
		const label = this.views.find((v) => v.id === view)?.label;
		this.#heading.textContent = label ?? this.title;
		document.title = [label, this.title].filter(Boolean).join(" · ");
	}

	#syncDetail(): void {
		const open = this.#slot.assignedElements().some((e) => !e.hasAttribute("hidden"));
		if (open === this.detailOpen) return;
		this.#frame.toggleAttribute("data-detail", open);
		if (this.#phone.matches) this.#focus();
	}

	#closeDetail(): void {
		const { view, query } = this.#route;
		location.replace(routeHref({ view, query }));
	}

	#escape(e: KeyboardEvent): void {
		if (e.key !== "Escape" || e.defaultPrevented) return;
		if (!this.detailOpen || !this.#phone.matches) return;
		// A dialog uses its own Escape.
		if (e.composedPath().some((t) => t instanceof HTMLDialogElement)) return;
		e.preventDefault();
		this.#closeDetail();
	}

	#key(): string {
		return `trebi-theme:${location.pathname}`;
	}

	#mode(): Mode {
		const set = document.documentElement.dataset.theme;
		if (set === "light" || set === "dark") return set;
		return this.#light.matches ? "light" : "dark";
	}

	/** The stored choice wins, then the attribute. With neither, the theme of the server stays. */
	#renderTheme(): void {
		const choice = localStorage.getItem(this.#key()) ?? this.getAttribute("theme");
		if (choice === null) this.#markTheme();
		else this.#apply(choice);
	}

	/** Any value but light and dark is auto: defaults.css then follows the system. */
	#apply(choice: string): void {
		const root = document.documentElement;
		const fixed = choice === "light" || choice === "dark";
		if (fixed) root.dataset.theme = choice;
		else delete root.dataset.theme;
		root.style.colorScheme = fixed ? choice : "";
		this.#markTheme();
	}

	#markTheme(): void {
		const next = this.#mode() === "dark" ? "light" : "dark";
		this.#theme.setAttribute("aria-label", `Use ${next} theme`);
		this.#theme.replaceChildren(icon(next === "light" ? "sun" : "moon"));
	}
}
