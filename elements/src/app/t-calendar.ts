import { loadRecords, type RecordRow } from "@trebi/elements";
import type { Where } from "../data/types";
import { TOUCH } from "./base";
import { icon } from "./icons";
import { node, RecordsElement } from "./records-element";
import { PHONE_MAX } from "./sizes";

/** One entry of a day. `date` and `end` are YYYY-MM-DD. */
type Entry = {
	key: string;
	date: string;
	end?: string;
	at?: string;
	time?: string;
	title: string;
	subtitle?: string;
};

const CHIPS = 2;

const STYLE = `
:host { container-type: inline-size; }
[part="header"] { display: flex; align-items: center; gap: 4px; margin-bottom: 8px; }
h2 { flex: 1; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; }
[part="prev"], [part="next"] { display: inline-flex; align-items: center; justify-content: center; min-width: 32px; padding: 4px; }
.body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
@container (min-width: 900px) { .body.wide { grid-template-columns: minmax(0, 1fr) 260px; } }
table { width: 100%; table-layout: fixed; border-collapse: collapse; background: var(--t-panel); }
th, td { border: 1px solid var(--t-border-strong); }
th { padding: 4px; font-size: 12px; font-weight: 600; color: var(--t-muted-foreground); }
td { height: 88px; padding: 4px; vertical-align: top; cursor: pointer; overflow: hidden; }
td:hover { background: var(--t-accent); }
td:focus-visible { outline: 2px solid var(--t-primary); outline-offset: -2px; }
.num { display: inline-block; min-width: 22px; border-radius: 11px; font-size: 12px; text-align: center; font-variant-numeric: tabular-nums; }
.other .num, .more { color: var(--t-muted-foreground); }
[aria-current] .num { background: var(--t-primary); color: var(--t-primary-foreground); font-weight: 600; }
td button[part="item"] { display: block; width: 100%; min-width: 0; min-height: 22px; margin-top: 2px; padding: 0 4px; overflow: hidden; border: 0; background: var(--t-accent-soft); font-size: 12px; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
td button::before { content: attr(title); }
.more::before { content: attr(data-text); display: block; font-size: 12px; }
[part="agenda"] { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
h3 { margin: 0 0 4px; font-size: 13px; font-weight: 600; color: var(--t-muted-foreground); }
ul { list-style: none; margin: 0; padding: 0; background: var(--t-panel); border: 1px solid var(--t-border); border-radius: var(--t-radius); overflow: hidden; }
li + li { border-top: 1px solid var(--t-border); }
[part="agenda"] [part="item"] { display: flex; align-items: baseline; gap: 12px; width: 100%; min-height: 44px; padding: 10px 12px; border: 0; border-radius: 0; background: none; color: var(--t-foreground); text-align: left; text-decoration: none; cursor: pointer; }
[part="agenda"] [part="item"]:hover { background: var(--t-accent); }
[part="agenda"] [part="item"]:focus-visible { outline: 2px solid var(--t-primary); outline-offset: -2px; }
.main { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.time, .sub, .none { color: var(--t-muted-foreground); font-size: 13px; }
.time { flex: none; font-variant-numeric: tabular-nums; }
.none { margin: 0; padding: 16px; text-align: center; }
@media ${TOUCH} {
	td button[part="item"] { min-height: 44px; }
	[part="prev"], [part="next"] { min-width: 44px; }
}
`;

const pad = (n: number) => String(n).padStart(2, "0");
const parse = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) => {
	const d = parse(day);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
};
/** The same day of another month, or its last day. */
const addMonths = (day: string, n: number) => {
	const d = parse(day);
	const at = d.getUTCDate();
	d.setUTCDate(1);
	d.setUTCMonth(d.getUTCMonth() + n);
	const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(at, last));
	return d.toISOString().slice(0, 10);
};
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const format = (day: string, options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(parse(day));

/** Records by date: a month grid and an agenda by day. */
export class TCalendar extends RecordsElement {
	static observedAttributes = [
		"records",
		"where",
		"date-field",
		"end-field",
		"title-field",
		"subtitle-field",
		"href",
		"month",
		"today",
		"mode",
		"week-start",
		"items",
	];
	#month = "";
	/** The day with the tab stop. */
	#cursor = "";
	#entries: Entry[] | null = null;
	#rows = new Map<string, unknown>();
	#wide = false;
	readonly #heading = node("h2", { id: "month", "aria-live": "polite" });
	readonly #body = node("div", { class: "body" });
	readonly #size = new ResizeObserver(() => {
		if (this.#isWide() !== this.#wide) this.#draw();
	});

	constructor() {
		super(STYLE);
		const step = (part: string, label: string, child: Node | string, run: () => void) => {
			const button = node("button", { type: "button", part, "aria-label": label }, child);
			button.addEventListener("click", run);
			return button;
		};
		const move = (n: number) => this.go(addMonths(`${this.month}-01`, n).slice(0, 7));
		this.content.append(
			node(
				"div",
				{ part: "header" },
				this.#heading,
				step("prev", "Previous month", icon("chevron-left"), () => move(-1)),
				step("today-button", "Today", "Today", () => {
					this.#cursor = this.#today();
					this.go(this.#cursor.slice(0, 7));
					this.#draw();
				}),
				step("next", "Next month", icon("chevron-right"), () => move(1)),
			),
			this.#body,
		);
		this.#body.addEventListener("click", (e) => this.#click(e));
		this.#body.addEventListener("keydown", (e) => this.#key(e));
	}

	/** The month that shows, as YYYY-MM. */
	get month(): string {
		return this.#month || this.getAttribute("month") || this.#today().slice(0, 7);
	}

	set month(value: string) {
		this.go(value);
	}

	go(month: string): void {
		if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === this.month) return;
		this.#month = month;
		this.#draw();
		this.schedule();
		this.emit("month", { month });
	}

	/** Shows the month of a day and puts the focus on the day. */
	focusDay(date: string): void {
		this.go(date.slice(0, 7));
		this.#cursor = date;
		this.#draw();
		const target = this.#wide ? `td[data-date="${date}"]` : `[data-day="${date}"] [data-row]`;
		this.#body.querySelector<HTMLElement>(target)?.focus();
	}

	override attributeChangedCallback(name?: string): void {
		if (name === "month") this.#month = "";
		if (name === "records" || name === "where" || name === "items") this.#entries = null;
		super.attributeChangedCallback();
	}

	protected override connected(): void {
		this.#size.observe(this);
	}

	protected override disconnected(): void {
		this.#size.disconnect();
		super.disconnected();
	}

	protected async load(gen: number): Promise<void> {
		if (!this.hasAttribute("records") && this.hasAttribute("items")) {
			this.#entries = JSON.parse(this.getAttribute("items") ?? "[]") as Entry[];
			this.#rows = new Map(this.#entries.map((e) => [e.key, e]));
		} else {
			if (!this.#entries) this.show("loading");
			if (!(await this.#read(gen))) return;
		}
		this.show("ready");
		this.#draw();
	}

	/** Reads the records of the 6 weeks of the grid. False: a newer run has the element. */
	async #read(gen: number): Promise<boolean> {
		const { hub, type } = await this.open();
		const { RecordsStore } = await loadRecords();
		const attr = (name: string) => this.getAttribute(name) ?? "";
		const from = type.fields.find((f) => f.name === attr("date-field"));
		if (!from) throw new Error("Set the date-field attribute to a date field of the records");
		const endName = attr("end-field");
		const first = this.#first();
		// A datetime field compares instants: the local midnight of the day.
		const bound = (day: string) =>
			from.type === "datetime" ? new Date(`${day}T00:00`).toISOString() : day;
		const only = this.getAttribute("where");
		const store = RecordsStore.of(this, type.name, only ? (JSON.parse(only) as Where) : undefined);
		const ranges: Where[] = [{ [from.name]: { gte: bound(first), lt: bound(addDays(first, 42)) } }];
		// A record with an end can start before the grid.
		if (endName)
			ranges.push({ [from.name]: { lt: bound(first) }, [endName]: { gte: bound(first) } });
		const found = await Promise.all(
			ranges.map((where) => store.query({ where, orderBy: [from.name] })),
		);
		const rows = found.flatMap((r) => r.rows as RecordRow[]);
		const used = type.fields.filter(
			(f) => f.name === attr("title-field") || f.name === attr("subtitle-field"),
		);
		const titles = await this.titles(hub, used, rows);
		if (!this.current(gen)) return false;
		this.watch(hub, [type.name, ...used.flatMap((f) => f.to ?? [])]);
		const text = (row: RecordRow, name: string) => this.text(type, titles, row, attr(name));
		const day = (v: unknown) => {
			if (!v) return undefined;
			const s = String(v);
			return s.length > 10 ? localDay(new Date(s)) : s;
		};
		this.#rows = new Map(rows.map((r) => [r.id, r]));
		this.#entries = rows.map((row) => {
			const at = String(row[from.name] ?? "");
			return {
				key: row.id,
				date: day(at) ?? "",
				end: day(row[endName]),
				at,
				time:
					at.length > 10
						? new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(new Date(at))
						: undefined,
				title: text(row, "title-field") || row.title,
				subtitle: text(row, "subtitle-field"),
			};
		});
		return true;
	}

	#today(): string {
		return this.getAttribute("today") || localDay(new Date());
	}

	#weekStart(): number {
		return this.getAttribute("week-start") === "0" ? 0 : 1;
	}

	/** The first day of the grid. */
	#first(): string {
		const day = `${this.month}-01`;
		return addDays(day, -((parse(day).getUTCDay() - this.#weekStart() + 7) % 7));
	}

	#isWide(): boolean {
		const mode = this.getAttribute("mode");
		if (mode === "month" || mode === "agenda") return mode === "month";
		return this.getBoundingClientRect().width > PHONE_MAX;
	}

	/** The entries of one day, in the order of their start. */
	#on(day: string): Entry[] {
		return (this.#entries ?? [])
			.filter((e) => e.date <= day && day <= (e.end && e.end > e.date ? e.end : e.date))
			.sort((a, b) => (a.at ?? a.time ?? "").localeCompare(b.at ?? b.time ?? ""));
	}

	#draw(): void {
		const month = this.month;
		if (!this.#cursor.startsWith(month)) {
			const today = this.#today();
			this.#cursor = today.startsWith(month) ? today : `${month}-01`;
		}
		const active = this.shadow.activeElement as HTMLElement | null;
		const { date, row } = active?.dataset ?? {};
		const day = active?.closest<HTMLElement>("[data-day]")?.dataset.day;
		this.#heading.textContent = format(`${month}-01`, { month: "long", year: "numeric" });
		this.#wide = this.#isWide();
		this.#body.className = this.#wide ? "body wide" : "body";
		this.#body.replaceChildren(...(this.#wide ? [this.#grid()] : []), this.#agenda());
		const again = date
			? `td[data-date="${this.#cursor}"]`
			: row && `[data-day="${day}"] [data-row="${CSS.escape(row)}"]`;
		if (again) this.#body.querySelector<HTMLElement>(again)?.focus();
	}

	#grid(): HTMLTableElement {
		const first = this.#first();
		const today = this.#today();
		const head = node("tr", { part: "row", role: "row" });
		for (let i = 0; i < 7; i++) {
			const d = addDays(first, i);
			head.append(
				node(
					"th",
					{ part: "weekday", role: "columnheader", abbr: format(d, { weekday: "long" }) },
					format(d, { weekday: "short" }),
				),
			);
		}
		const body = node("tbody");
		for (let week = 0; week < 6; week++) {
			const tr = node("tr", { part: "row", role: "row" });
			for (let i = 0; i < 7; i++) {
				const d = addDays(first, week * 7 + i);
				const entries = this.#on(d);
				const label = format(d, {
					weekday: "long",
					day: "numeric",
					month: "long",
					year: "numeric",
				});
				const td = node("td", {
					part: "day",
					role: "gridcell",
					tabindex: d === this.#cursor ? "0" : "-1",
					"aria-label": `${label}, ${entries.length} ${entries.length === 1 ? "item" : "items"}`,
					"data-date": d,
				});
				if (d === today) td.setAttribute("aria-current", "date");
				if (!d.startsWith(this.month)) td.className = "other";
				td.append(node("span", { class: "num" }, String(parse(d).getUTCDate())));
				// The text comes from CSS, so that the name of the cell holds all of its visible text.
				for (const e of entries.slice(0, CHIPS)) {
					const chip = node("button", {
						type: "button",
						part: "item",
						tabindex: "-1",
						"aria-hidden": "true",
						title: e.title,
					});
					chip.dataset.chip = e.key;
					td.append(chip);
				}
				if (entries.length > CHIPS)
					td.append(
						node("span", { class: "more", "data-text": `+${entries.length - CHIPS} more` }),
					);
				tr.append(td);
			}
			body.append(tr);
		}
		return node(
			"table",
			{ part: "grid", role: "grid", "aria-labelledby": "month" },
			node("thead", {}, head),
			body,
		);
	}

	#agenda(): HTMLElement {
		const agenda = node("div", { part: "agenda" });
		for (let d = `${this.month}-01`; d.startsWith(this.month); d = addDays(d, 1)) {
			const entries = this.#on(d);
			if (!entries.length) continue;
			const id = `day-${d}`;
			const list = node("ul", { role: "list", "aria-labelledby": id });
			for (const e of entries) {
				const open = this.control("item", e.key, this.link(e.key));
				const main = node("span", { class: "main" }, node("span", {}, e.title));
				if (e.subtitle) main.append(node("span", { class: "sub" }, e.subtitle));
				if (e.time) open.append(node("span", { class: "time" }, e.time));
				open.append(main);
				list.append(node("li", {}, open));
			}
			const heading = node(
				"h3",
				{ id },
				format(d, { weekday: "short", day: "numeric", month: "long" }),
			);
			agenda.append(node("section", { part: "agenda-day", "data-day": d }, heading, list));
		}
		if (!agenda.childElementCount)
			agenda.append(node("p", { class: "none" }, `Nothing in ${this.#heading.textContent}`));
		return agenda;
	}

	/** Enter or a click on a day: one entry opens, more show in the agenda. */
	#activate(date: string): void {
		this.focusDay(date);
		const entries = this.#on(date);
		const first = this.#body.querySelector<HTMLElement>(`[data-day="${date}"] [data-row]`);
		if (entries.length === 1) first?.click();
		else if (entries.length > 1) {
			first?.focus();
			first?.scrollIntoView({ block: "nearest" });
			this.emit("day", { date });
		}
	}

	#click(e: Event): void {
		const target = e.target as HTMLElement;
		const chip = target.dataset.chip;
		if (chip !== undefined) {
			const entry = this.#body.querySelector<HTMLElement>(`[data-row="${CSS.escape(chip)}"]`);
			// A day of another month is not in the agenda.
			if (entry) entry.click();
			else this.emit("open", { id: chip, row: this.#rows.get(chip) }, true);
			return;
		}
		const day = target.closest<HTMLElement>("td[data-date]")?.dataset.date;
		if (day) this.#activate(day);
		else this.opened(e, this.#rows);
	}

	#key(e: KeyboardEvent): void {
		const day = (e.target as HTMLElement).dataset.date;
		if (!day) return;
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			this.#activate(day);
			return;
		}
		const column = (parse(day).getUTCDay() - this.#weekStart() + 7) % 7;
		const days: Record<string, number> = {
			ArrowLeft: -1,
			ArrowRight: 1,
			ArrowUp: -7,
			ArrowDown: 7,
			Home: -column,
			End: 6 - column,
		};
		const months = e.key === "PageUp" ? -1 : e.key === "PageDown" ? 1 : 0;
		if (!months && !(e.key in days)) return;
		e.preventDefault();
		this.focusDay(months ? addMonths(day, months) : addDays(day, days[e.key] ?? 0));
	}
}
