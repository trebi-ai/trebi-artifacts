// The input of each field type of a record form.
import type { RecordFieldInfo, RecordItem } from "../runtime/protocol";
import type { RecordsClient } from "../runtime/records";
import { fieldLabel, fieldText } from "./format";

/** One input. `read` gives the value to write, null for none. It throws the text of a fault. */
export type Control = {
	node: HTMLElement;
	/** The element that takes the label, the focus, and the error. */
	input: HTMLElement;
	read(): unknown;
};

export type ControlContext = {
	id: string;
	disabled: boolean;
	client(type: string): RecordsClient;
};

/** The most records of a link list. With more, the person searches. */
const LINKS = 200;
const FOUND = 50;
const UNITS = { minutes: 60, hours: 3600, days: 86400 } as const;
const EVERY = { DAILY: "days", WEEKLY: "weeks", MONTHLY: "months", YEARLY: "years" } as const;

const el = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	props: Partial<HTMLElementTagNameMap[K]> = {},
): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), props);

const option = (value: string, text: string) => el("option", { value, textContent: text });

const select = (options: [string, string][], value: string, disabled: boolean) => {
	const s = el("select", { disabled });
	s.append(...options.map(([v, t]) => option(v, t)));
	s.value = value;
	return s;
};

const row = (...nodes: (Node | string)[]) => {
	const box = el("div", { className: "row" });
	box.append(...nodes);
	return box;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** The value of a datetime-local input, in the time of the page. */
function localTime(v: string): string {
	const d = new Date(v);
	if (Number.isNaN(d.getTime())) return "";
	const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	return `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The same instant as RFC 3339, with the offset of the page. */
function withOffset(local: string): string {
	const off = -new Date(local).getTimezoneOffset();
	const abs = Math.abs(off);
	return `${local}:00${off < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** A number as the person writes it: with a point or with a comma. */
function numberOf(text: string): number {
	const s = text.replace(/\s/g, "");
	return Number(s.includes(".") ? s : s.replace(",", "."));
}

const decimalsOf = (n: number) => String(n).split(".")[1]?.length ?? 0;

function currencyOf(code: string) {
	const format = new Intl.NumberFormat(undefined, { style: "currency", currency: code });
	return {
		digits: format.resolvedOptions().maximumFractionDigits ?? 2,
		sign: format.formatToParts(0).find((p) => p.type === "currency")?.value ?? code,
	};
}

/** A decimal field: the number and the money types. */
function decimal(f: RecordFieldInfo, value: unknown, ctx: ControlContext): Control {
	const money = f.type === "money" ? currencyOf(f.currency ?? "USD") : null;
	const digits = money ? money.digits : f.decimals;
	const shown =
		typeof value === "number"
			? new Intl.NumberFormat(undefined, {
					useGrouping: false,
					minimumFractionDigits: money ? money.digits : 0,
					maximumFractionDigits: money ? money.digits : 20,
				}).format(value)
			: "";
	const input = el("input", { id: ctx.id, inputMode: "decimal", value: shown });
	input.autocomplete = "off";
	input.readOnly = ctx.disabled;
	const unit = el("span", { className: "affix", textContent: money?.sign ?? f.unit ?? "" });
	unit.id = `${ctx.id}-unit`;
	if (f.unit) input.setAttribute("aria-describedby", unit.id);
	const node = money ? row(unit, input) : f.unit ? row(input, unit) : row(input);
	return {
		node,
		input,
		read() {
			const text = input.value.trim();
			if (!text) return null;
			const n = numberOf(text);
			if (!Number.isFinite(n)) throw "Enter a number";
			if (digits !== undefined && decimalsOf(n) > digits)
				throw digits === 0 ? "Enter a whole number" : `Use at most ${digits} decimals`;
			if (f.type === "number" && f.min !== undefined && n < f.min) throw `Enter ${f.min} or more`;
			if (f.type === "number" && f.max !== undefined && n > f.max) throw `Enter ${f.max} or less`;
			return n;
		},
	};
}

function duration(value: unknown, ctx: ControlContext): Control {
	const seconds = typeof value === "number" ? value : null;
	const unit =
		seconds && seconds % UNITS.days === 0
			? "days"
			: seconds && seconds % UNITS.hours === 0
				? "hours"
				: "minutes";
	const input = el("input", {
		id: ctx.id,
		inputMode: "decimal",
		value: seconds === null ? "" : String(seconds / UNITS[unit]),
		readOnly: ctx.disabled,
	});
	const units = select(
		Object.keys(UNITS).map((u) => [u, u]),
		unit,
		ctx.disabled,
	);
	units.setAttribute("aria-label", "Unit");
	return {
		node: row(input, units),
		input,
		read() {
			const text = input.value.trim();
			if (!text) return null;
			const n = numberOf(text);
			if (!Number.isFinite(n) || n < 0) throw "Enter a number";
			return Math.round(n * UNITS[units.value as keyof typeof UNITS]);
		},
	};
}

function repeat(value: unknown, ctx: ControlContext): Control {
	const rule = typeof value === "string" ? value : "";
	const parts = new Map(rule.split(";").map((p) => p.split("=") as [string, string]));
	const freq = parts.get("FREQ") ?? "";
	const interval = parts.get("INTERVAL") ?? "1";
	const unit = select([["", "Does not repeat"], ...Object.entries(EVERY)], freq, ctx.disabled);
	unit.id = ctx.id;
	const n = el("input", {
		type: "number",
		min: "1",
		step: "1",
		value: interval,
		readOnly: ctx.disabled,
	});
	n.setAttribute("aria-label", "Interval");
	const every = el("span", { className: "affix", textContent: "Every" });
	const show = () => {
		every.hidden = n.hidden = !unit.value;
	};
	unit.addEventListener("change", show);
	show();
	return {
		node: row(every, n, unit),
		input: unit,
		read() {
			if (!unit.value) return null;
			const count = Number(n.value);
			if (!Number.isInteger(count) || count < 1) throw "Enter a whole number";
			// An untouched rule keeps the parts that the two inputs do not show.
			if (unit.value === freq && count === Number(interval)) return rule;
			return count > 1 ? `FREQ=${unit.value};INTERVAL=${count}` : `FREQ=${unit.value}`;
		},
	};
}

function choice(f: RecordFieldInfo, value: unknown, ctx: ControlContext): Control {
	const options = f.options ?? [];
	const current = typeof value === "string" ? value : "";
	if (options.length > 4 || ctx.disabled) {
		const s = select(
			[["", "—"], ...options.map((o) => [o, o] as [string, string])],
			current,
			ctx.disabled,
		);
		s.id = ctx.id;
		return { node: s, input: s, read: () => s.value || null };
	}
	const segment = el("t-segment" as "div", { id: ctx.id });
	segment.setAttribute("items", JSON.stringify(options.map((o) => ({ value: o, label: o }))));
	segment.setAttribute("value", current);
	segment.setAttribute("label", fieldLabel(f));
	// The change of the segment is not a change of the form for the page.
	segment.addEventListener("change", (e) => {
		e.stopPropagation();
		segment.dispatchEvent(new Event("input", { bubbles: true }));
	});
	return { node: segment, input: segment, read: () => segment.getAttribute("value") || null };
}

function link(f: RecordFieldInfo, value: unknown, ctx: ControlContext): Control {
	const current = typeof value === "string" ? value : "";
	const s = select([["", "—"]], "", ctx.disabled);
	s.id = ctx.id;
	// The value stays while the list loads, and when the list does not hold it.
	if (current) s.append(option(current, current));
	s.value = current;
	const box = el("div", { className: "stack" });
	box.append(s);
	const client = ctx.client(f.to ?? "");
	const fill = (items: RecordItem[]) => {
		const kept = s.value;
		const chosen = kept && !items.some((i) => i.id === kept) ? s.selectedOptions[0] : null;
		s.replaceChildren(option("", "—"), ...items.map((i) => option(i.id, i.title)));
		if (chosen) s.append(chosen);
		s.value = kept;
	};
	const fail = (err: unknown) => {
		const note = el("span", { className: "error", textContent: (err as Error).message });
		note.setAttribute("role", "alert");
		box.append(note);
	};
	void (async () => {
		const page = await client.list({ limit: LINKS });
		fill(page.items);
		if (current && !page.items.some((i) => i.id === current)) {
			const item = await client.get(current);
			const own = [...s.options].find((o) => o.value === current);
			if (own) own.textContent = item.title;
		}
		if (!page.next_cursor || ctx.disabled) return;
		const search = el("input", { type: "search", placeholder: "Search" });
		search.setAttribute("aria-label", `Search ${fieldLabel(f)}`);
		let last = 0;
		search.addEventListener("input", (e) => {
			e.stopPropagation();
			const mine = ++last;
			client
				.list({ q: search.value.trim(), limit: FOUND })
				.then((found) => mine === last && fill(found.items), fail);
		});
		box.prepend(search);
	})().catch(fail);
	return { node: box, input: s, read: () => s.value || null };
}

function tags(f: RecordFieldInfo, value: unknown, ctx: ControlContext): Control {
	const chosen = new Set(Array.isArray(value) ? (value as string[]) : []);
	const options = f.options ?? [];
	const box = el("div", { className: "stack" });
	if (options.length) {
		box.setAttribute("role", "group");
		box.id = ctx.id;
		box.tabIndex = -1;
		const list = el("div", { className: "row wrap" });
		for (const name of options) {
			const check = el("input", {
				type: "checkbox",
				checked: chosen.has(name),
				disabled: ctx.disabled,
			});
			check.addEventListener("change", () => {
				if (check.checked) chosen.add(name);
				else chosen.delete(name);
			});
			const label = el("label", { className: "check" });
			label.append(check, name);
			list.append(label);
		}
		box.append(list);
		return {
			node: box,
			input: box,
			read: () => (chosen.size ? options.filter((o) => chosen.has(o)) : null),
		};
	}
	const chips = el("div", { className: "row wrap" });
	const input = el("input", { id: ctx.id, readOnly: ctx.disabled });
	input.autocomplete = "off";
	const draw = () => {
		chips.hidden = chosen.size === 0;
		chips.replaceChildren(
			...[...chosen].map((name) => {
				const chip = el("button", {
					type: "button",
					className: "chip",
					textContent: ctx.disabled ? name : `${name} ×`,
					disabled: ctx.disabled,
				});
				chip.setAttribute("aria-label", ctx.disabled ? name : `Remove ${name}`);
				chip.addEventListener("click", () => {
					chosen.delete(name);
					draw();
					input.focus();
					input.dispatchEvent(new Event("input", { bubbles: true }));
				});
				return chip;
			}),
		);
	};
	const add = () => {
		for (const name of input.value.split(",")) if (name.trim()) chosen.add(name.trim());
		input.value = "";
		draw();
	};
	input.addEventListener("keydown", (e) => {
		if (e.key !== "Enter" && e.key !== ",") return;
		if (e.key === "Enter" && !input.value.trim()) return;
		e.preventDefault();
		add();
	});
	input.addEventListener("input", () => {
		if (input.value.includes(",")) add();
	});
	draw();
	box.append(chips, input);
	return {
		node: box,
		input,
		read() {
			const typed = input.value.trim();
			const all = typed ? [...new Set([...chosen, typed])] : [...chosen];
			return all.length ? all : null;
		},
	};
}

/** The input of a field with its start value. */
export function control(f: RecordFieldInfo, value: unknown, ctx: ControlContext): Control {
	switch (f.type) {
		case "number":
		case "money":
			return decimal(f, value, ctx);
		case "duration":
			return duration(value, ctx);
		case "repeat":
			return repeat(value, ctx);
		case "choice":
			return choice(f, value, ctx);
		case "link":
			return link(f, value, ctx);
		case "tags":
			return tags(f, value, ctx);
		case "yes_no": {
			const input = el("input", {
				type: "checkbox",
				id: ctx.id,
				checked: value === true,
				disabled: ctx.disabled,
			});
			const label = el("label", { className: "check" });
			label.append(input, fieldLabel(f));
			return { node: label, input, read: () => input.checked };
		}
		case "long_text": {
			const input = el("textarea", { id: ctx.id, rows: 3, readOnly: ctx.disabled });
			input.value = typeof value === "string" ? value : "";
			return { node: input, input, read: () => input.value || null };
		}
		case "date": {
			const input = el("input", { type: "date", id: ctx.id, readOnly: ctx.disabled });
			input.value = typeof value === "string" ? value : "";
			return { node: input, input, read: () => input.value || null };
		}
		case "datetime": {
			const input = el("input", { type: "datetime-local", id: ctx.id, readOnly: ctx.disabled });
			const start = typeof value === "string" ? localTime(value) : "";
			input.value = start;
			return {
				node: input,
				input,
				// An untouched time keeps its seconds.
				read: () => (!input.value ? null : input.value === start ? value : withOffset(input.value)),
			};
		}
		case "image":
		case "file": {
			// Upload comes later. The form shows the file only.
			const name = el("output", { id: ctx.id, textContent: fieldText(value, f) });
			return { node: name, input: name, read: () => value ?? null };
		}
		default: {
			const input = el("input", { type: "text", id: ctx.id, readOnly: ctx.disabled });
			input.autocomplete = "off";
			input.value = typeof value === "string" ? value : "";
			return { node: input, input, read: () => input.value.trim() || null };
		}
	}
}
