import { loadRecords, type RecordRow } from "@trebi/elements";
import type { Where } from "../data/types";
import { TOUCH } from "./base";
import { node, RecordsElement } from "./records-element";
import { PHONE_MAX } from "./sizes";
import type { TSheet } from "./t-sheet";
import { TToast } from "./t-toast";

type Card = { key: string; column: string; title: string; subtitle?: string };

const STYLE = `
:host { container-type: inline-size; }
[part="board"] { display: flex; align-items: flex-start; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; padding-bottom: 4px; }
[part="column"] { flex: 1 0 240px; min-width: 0; min-height: 120px; padding: 8px; scroll-snap-align: start; background: var(--t-muted); border: 1px solid var(--t-border); border-radius: var(--t-radius); }
[part="column"].over { border-color: var(--t-primary); }
@container (max-width: ${PHONE_MAX}px) { [part="column"] { flex: 0 0 85%; } }
[part="column-heading"] { display: flex; gap: 6px; margin: 0 0 8px; padding: 0 4px; font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
[part="count"] { color: var(--t-muted-foreground); font-weight: 400; font-variant-numeric: tabular-nums; }
ul { display: flex; flex-direction: column; gap: 8px; list-style: none; margin: 0; padding: 0; }
[part="card"] { background: var(--t-panel); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
[part="card"].dragging { position: relative; z-index: 1; box-shadow: var(--t-overlay-shadow); cursor: grabbing; }
.open { display: flex; flex-direction: column; align-items: flex-start; width: 100%; min-height: 44px; padding: 10px 12px 4px; border: 0; background: none; color: var(--t-foreground); text-align: left; text-decoration: none; overflow-wrap: anywhere; cursor: pointer; }
.open:focus-visible { outline: 2px solid var(--t-primary); outline-offset: -2px; }
.title { font-weight: 500; }
.sub { color: var(--t-muted-foreground); font-size: 13px; }
[part="move"] { display: block; margin-left: auto; min-height: 44px; min-width: 44px; padding: 4px 12px; border: 0; background: none; font-size: 13px; color: var(--t-muted-foreground); }
.menu { position: fixed; inset: auto; margin: 0; min-width: 180px; max-height: 60vh; overflow: auto; padding: 4px; color: var(--t-foreground); background: var(--t-panel); border: 1px solid var(--t-border-strong); border-radius: var(--t-radius); box-shadow: var(--t-overlay-shadow); }
.menu button, t-sheet button { display: block; width: 100%; min-height: 36px; border: 0; background: none; text-align: left; }
t-sheet button { min-height: 44px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media ${TOUCH} {
	.menu button { min-height: 44px; }
}
`;

/** Records by state: one column for each value of a choice field. */
export class TBoard extends RecordsElement {
	static observedAttributes = [
		"records",
		"where",
		"column-field",
		"columns",
		"title-field",
		"subtitle-field",
		"sort",
		"href",
		"items",
	];
	#cards: Card[] | null = null;
	#columns: string[] = [];
	#rows = new Map<string, unknown>();
	/** The new column of each card whose write runs. */
	readonly #pending = new Map<string, string>();
	#drag: AbortController | null = null;
	#dragging = false;
	readonly #live = node("div", { class: "sr", "aria-live": "polite" });
	readonly #board = node("div", { part: "board" });
	readonly #menu = node("div", { class: "menu", role: "menu", popover: "auto" });
	#sheet: TSheet | null = null;

	constructor() {
		super(STYLE);
		this.content.append(this.#board, this.#live);
		this.shadow.append(this.#menu);
		this.#board.addEventListener("click", (e) => this.#click(e));
		this.#board.addEventListener("pointerdown", (e) => this.#press(e));
		// A drag by touch must not scroll the page.
		this.#board.addEventListener("touchmove", (e) => this.#dragging && e.preventDefault(), {
			passive: false,
		});
		this.#board.addEventListener("contextmenu", (e) => this.#dragging && e.preventDefault());
		this.#menu.addEventListener("keydown", (e) => this.#menuKey(e));
	}

	override attributeChangedCallback(name?: string): void {
		if (name === "records" || name === "where" || name === "items") this.#cards = null;
		super.attributeChangedCallback();
	}

	protected override disconnected(): void {
		this.#drag?.abort();
		super.disconnected();
	}

	protected async load(gen: number): Promise<void> {
		const given = this.getAttribute("columns");
		if (!this.hasAttribute("records") && this.hasAttribute("items")) {
			const items = JSON.parse(this.getAttribute("items") ?? "[]") as Card[];
			this.#cards = items;
			this.#rows = new Map(items.map((c) => [c.key, c]));
			this.#columns = given ? JSON.parse(given) : [...new Set(items.map((c) => c.column))];
		} else {
			if (!this.#cards) this.show("loading");
			if (!(await this.#read(gen, given))) return;
		}
		this.show("ready");
		this.#draw();
	}

	#field(): string {
		return this.getAttribute("column-field") ?? "";
	}

	/** False: a newer run has the element. */
	async #read(gen: number, given: string | null): Promise<boolean> {
		const { hub, type } = await this.open();
		const { RecordsStore } = await loadRecords();
		const by = type.fields.find((f) => f.name === this.#field());
		if (!by?.options)
			throw new Error("Set the column-field attribute to a choice field of the records");
		const where = this.getAttribute("where");
		const store = RecordsStore.of(
			this,
			type.name,
			where ? (JSON.parse(where) as Where) : undefined,
		);
		const rs = await store.query({
			orderBy: this.getAttribute("sort")?.split(",").filter(Boolean),
		});
		const rows = rs.rows as RecordRow[];
		const names = [this.getAttribute("title-field"), this.getAttribute("subtitle-field")];
		const used = type.fields.filter((f) => names.includes(f.name));
		const titles = await this.titles(hub, used, rows);
		if (!this.current(gen)) return false;
		this.watch(hub, [type.name, ...used.flatMap((f) => f.to ?? [])]);
		const [title, subtitle] = names;
		const options = by.options;
		const column = (row: RecordRow) => {
			const value = String(row[by.name] ?? "");
			return options.includes(value) ? value : "";
		};
		this.#columns = given ? JSON.parse(given) : options;
		// A record with no value, or with a value that the field does not have, still shows.
		if (rows.some((row) => !column(row))) this.#columns = [...this.#columns, ""];
		this.#rows = new Map(rows.map((r) => [r.id, r]));
		this.#cards = rows.map((row) => ({
			key: row.id,
			column: column(row),
			title: (title && this.text(type, titles, row, title)) || row.title,
			subtitle: subtitle ? this.text(type, titles, row, subtitle) : "",
		}));
		return true;
	}

	#draw(): void {
		// A new draw removes the card that a drag holds.
		this.#drag?.abort();
		const active = this.shadow.activeElement as HTMLElement | null;
		const key = active?.closest<HTMLElement>("[data-card]")?.dataset.card;
		const onMove = active?.getAttribute("part") === "move";
		const left = this.#board.scrollLeft;
		const cards = this.#cards ?? [];
		this.#board.replaceChildren(
			...this.#columns.map((name, i) => {
				const mine = cards.filter((c) => (this.#pending.get(c.key) ?? c.column) === name);
				const heading = node(
					"h3",
					{ part: "column-heading", id: `column-${i}` },
					`${name || "Not set"} `,
					this.span("count", String(mine.length)),
				);
				const list = node(
					"ul",
					{ role: "list" },
					...mine.map((c) => node("li", {}, this.#card(c))),
				);
				const section = node("section", { part: "column", "aria-labelledby": heading.id });
				section.dataset.column = name;
				section.append(heading, list);
				return section;
			}),
		);
		// A board with no card has nothing else that takes the focus for its scroll.
		if (cards.length) this.#board.removeAttribute("tabindex");
		else this.#board.tabIndex = 0;
		this.#board.scrollLeft = left;
		if (key !== undefined) this.#focus(key, onMove);
	}

	#card(c: Card): HTMLElement {
		const open = this.control("", c.key, this.link(c.key));
		open.removeAttribute("part");
		open.className = "open";
		open.draggable = false;
		open.append(node("span", { class: "title" }, c.title));
		if (c.subtitle) open.append(node("span", { class: "sub" }, c.subtitle));
		const move = node(
			"button",
			{
				type: "button",
				part: "move",
				"aria-haspopup": "true",
				"aria-label": `Move to…, ${c.title}`,
			},
			"Move to…",
		);
		if (this.#pending.has(c.key)) move.setAttribute("aria-disabled", "true");
		const card = node("div", { part: "card" }, open, move);
		card.dataset.card = c.key;
		return card;
	}

	#focus(key: string, onMove: boolean): void {
		const card = this.#board.querySelector(`[data-card="${CSS.escape(key)}"]`);
		card?.querySelector<HTMLElement>(onMove ? "[part=move]" : ".open")?.focus();
	}

	#click(e: Event): void {
		const move = (e.target as Element).closest<HTMLElement>("[part=move]");
		if (!move) {
			this.opened(e, this.#rows);
			return;
		}
		const key = move.parentElement?.dataset.card;
		const card = this.#cards?.find((c) => c.key === key);
		if (card && !this.#pending.has(card.key)) this.#choose(card, move);
	}

	/** Offers the other columns: a sheet on a phone, else a menu at the button. */
	#choose(card: Card, button: HTMLElement): void {
		const phone = matchMedia(`(max-width: ${PHONE_MAX}px)`).matches;
		const choices = this.#columns
			.filter((name) => name && name !== card.column)
			.map((name) => {
				const b = node("button", { type: "button" }, name);
				if (!phone) b.setAttribute("role", "menuitem");
				b.addEventListener("click", () => {
					if (phone) this.#sheet?.close();
					else this.#menu.hidePopover();
					void this.#move(card, name, true);
				});
				return b;
			});
		if (phone) {
			if (!this.#sheet) {
				this.#sheet = document.createElement("t-sheet") as TSheet;
				this.shadow.append(this.#sheet);
			}
			this.#sheet.setAttribute("heading", `Move ${card.title} to`);
			this.#sheet.replaceChildren(...choices);
			this.#sheet.show(button);
			return;
		}
		this.#menu.setAttribute("aria-label", `Move ${card.title} to`);
		this.#menu.replaceChildren(...choices);
		this.#menu.showPopover();
		const at = button.getBoundingClientRect();
		const { offsetWidth: width, offsetHeight: height } = this.#menu;
		const below = at.bottom + height + 4 <= innerHeight;
		this.#menu.style.left = `${Math.max(8, Math.min(at.right - width, innerWidth - width - 8))}px`;
		this.#menu.style.top = `${below ? at.bottom + 4 : Math.max(8, at.top - height - 4)}px`;
		choices[0]?.focus();
	}

	#menuKey(e: KeyboardEvent): void {
		const items = [...this.#menu.querySelectorAll("button")];
		const at = items.indexOf(this.shadow.activeElement as HTMLButtonElement);
		const to: Record<string, number> = {
			ArrowDown: at + 1,
			ArrowUp: at - 1,
			Home: 0,
			End: items.length - 1,
		};
		const next = to[e.key];
		if (next !== undefined) {
			e.preventDefault();
			items[(next + items.length) % items.length]?.focus();
		} else if (e.key === "Escape" || e.key === "Tab") {
			e.preventDefault();
			this.#menu.hidePopover();
		}
	}

	/** Puts the card in the column at once, and back when the write fails. */
	async #move(card: Card, to: string, focus: boolean): Promise<void> {
		const { key: id, column: from } = card;
		if (from === to || this.#pending.has(id)) return;
		if (!this.emit("move", { id, from, to }, true)) return;
		this.#pending.set(id, to);
		this.#draw();
		if (focus) this.#focus(id, true);
		try {
			let row = this.#rows.get(id);
			const type = this.getAttribute("records");
			if (type) {
				const { RecordsHub, rowOf } = await loadRecords();
				const client = RecordsHub.of(this.ownerDocument).client(type);
				const ifRevision = (row as RecordRow).revision;
				row = rowOf(await client.change(id, { [this.#field()]: to }, { ifRevision }));
				this.#rows.set(id, row);
			}
			card.column = to;
			const now = this.#cards?.find((c) => c.key === id);
			if (now) now.column = to;
			this.#pending.delete(id);
			this.#draw();
			this.#live.textContent = `Moved ${card.title} to ${to}`;
			this.emit("moved", { row });
		} catch (err) {
			this.#pending.delete(id);
			this.#draw();
			if (focus) this.#focus(id, true);
			TToast.show(err instanceof Error ? err.message : String(err), { tone: "bad" });
			// The record can differ from the card now.
			this.schedule();
		}
	}

	// A mouse drags at once. A finger first holds still, so that a swipe still scrolls.
	#press(e: PointerEvent): void {
		const target = e.target as Element;
		const el = target.closest<HTMLElement>("[part=card]");
		const card = this.#cards?.find((c) => c.key === el?.dataset.card);
		if (!el || !card || e.button !== 0 || target.closest("[part=move]")) return;
		this.#drag?.abort();
		const drag = new AbortController();
		this.#drag = drag;
		const { signal } = drag;
		const mouse = e.pointerType === "mouse";
		const start = { x: e.clientX, y: e.clientY, scroll: this.#board.scrollLeft };
		let x = start.x;
		let y = start.y;
		let over: HTMLElement | undefined;
		let edge = 0;
		const follow = () => {
			const dx = x - start.x + this.#board.scrollLeft - start.scroll;
			el.style.transform = `translate(${dx}px, ${y - start.y}px)`;
			const box = this.#board.getBoundingClientRect();
			over?.classList.remove("over");
			over = [...this.#board.querySelectorAll<HTMLElement>("[part=column]")].find((c) => {
				const r = c.getBoundingClientRect();
				return x >= r.left && x <= r.right && y >= box.top && y <= box.bottom;
			});
			over?.classList.add("over");
		};
		const lift = () => {
			this.#dragging = true;
			el.classList.add("dragging");
			this.#board.style.scrollSnapType = "none";
			edge = window.setInterval(() => {
				const box = this.#board.getBoundingClientRect();
				const step = x > box.right - 40 ? 12 : x < box.left + 40 ? -12 : 0;
				if (!step) return;
				this.#board.scrollLeft += step;
				follow();
			}, 30);
		};
		const hold = mouse ? 0 : window.setTimeout(lift, 300);
		signal.addEventListener("abort", () => {
			clearTimeout(hold);
			clearInterval(edge);
			this.#dragging = false;
			el.classList.remove("dragging");
			el.style.transform = "";
			over?.classList.remove("over");
			this.#board.style.scrollSnapType = "";
		});
		const move = (m: PointerEvent) => {
			x = m.clientX;
			y = m.clientY;
			if (!this.#dragging) {
				if (Math.hypot(x - start.x, y - start.y) < 8) return;
				if (!mouse) return drag.abort();
				lift();
			}
			follow();
		};
		const up = () => {
			const to = this.#dragging ? over?.dataset.column : undefined;
			if (this.#dragging) this.#swallowClick();
			drag.abort();
			if (to) void this.#move(card, to, false); // "" is the column of no value
		};
		window.addEventListener("pointermove", move, { signal });
		window.addEventListener("pointerup", up, { signal });
		window.addEventListener("pointercancel", () => drag.abort(), { signal });
		window.addEventListener("keydown", (k) => k.key === "Escape" && drag.abort(), { signal });
	}

	// The end of a drag must not open the card.
	#swallowClick(): void {
		const stop = (e: Event) => {
			e.preventDefault();
			e.stopPropagation();
		};
		this.#board.addEventListener("click", stop, { capture: true });
		setTimeout(() => this.#board.removeEventListener("click", stop, { capture: true }));
	}
}
