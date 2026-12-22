import { loadRecords, type RecordChange, type RecordRow } from "@trebi/elements";
import type { RecordFieldInfo, RecordTypeInfo } from "../runtime/protocol";
import type { RecordsClient } from "../runtime/records";
import { type Control, control } from "./form-fields";
import { fieldLabel } from "./format";
import { RecordsElement } from "./records-element";

type FieldSpec = string | { name: string; label?: string; hint?: string };
type Entry = {
	field: RecordFieldInfo;
	control: Control;
	error: HTMLElement;
	/** The value at the start, as JSON. */
	start: string | null;
};
export type FieldFault = { field: string; message: string };

const STYLE = `
form { display: flex; flex-direction: column; gap: 16px; }
[part="field"] { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
[part="label"] { font-size: 13px; font-weight: 500; }
[part="input"] > :not(.row, .stack, .check, t-segment), [part="input"] .stack > :not(.row) { width: 100%; }
progress { width: 100%; accent-color: var(--t-primary); }
.thumb { padding: 0; overflow: hidden; }
.thumb img { display: block; max-width: 128px; max-height: 128px; }
[part="input"] a { display: inline-flex; align-items: center; min-height: 44px; color: var(--t-primary); overflow-wrap: anywhere; }
textarea { resize: vertical; field-sizing: content; min-height: 4.5em; max-height: 12em; }
.row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.row input:not([type="checkbox"]) { flex: 1; width: 0; }
.row input[type="number"] { flex: none; width: 5em; }
.row.wrap { flex-wrap: wrap; }
.stack { display: flex; flex-direction: column; gap: 8px; }
.affix { flex: none; color: var(--t-muted-foreground); }
.check { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; align-self: flex-start; }
.check input { width: 20px; height: 20px; min-width: 0; min-height: 0; margin: 0; accent-color: var(--t-primary); }
.chip { padding: 2px 10px; border-radius: 999px; }
[part="hint"] { font-size: 12px; color: var(--t-muted-foreground); }
[part="error"], .error { font-size: 12px; color: var(--t-fail); }
[aria-invalid="true"] { border-color: var(--t-fail); }
[part="ai"] { font-size: 12px; font-weight: 600; color: var(--t-primary); }
[data-ai] :is(input:not([type="checkbox"]), select, textarea) { border-color: var(--t-primary); background-color: var(--t-accent-soft); }
.alert { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--t-fail); }
[part="actions"] { display: flex; justify-content: flex-end; gap: 8px; }
[type="submit"] { background: var(--t-primary); border-color: var(--t-primary); color: var(--t-primary-foreground); font-weight: 600; }
[type="submit"]:hover:not(:disabled) { background: var(--t-primary); filter: brightness(1.08); }
`;

/** A form that adds or changes one record. The field types give the inputs. */
export class TRecordForm extends RecordsElement {
	static observedAttributes = [
		"records",
		"record-id",
		"fields",
		"values",
		"submit-label",
		"readonly",
	];
	#entries: Entry[] = [];
	#record: RecordRow | null = null;
	#client: ((type: string) => RecordsClient) | null = null;
	#type: RecordTypeInfo | null = null;
	#alert = document.createElement("div");
	#dirty = false;
	#saving = false;

	constructor() {
		super(STYLE);
	}

	focusFirst(): void {
		this.#entries[0]?.control.input.focus();
	}

	/** Puts the start values back. */
	reset(): void {
		this.#dirty = false;
		if (this.#type) this.#render(this.#type);
	}

	async submit(): Promise<RecordRow | null> {
		if (!this.#client || !this.#type || this.#saving || this.hasAttribute("readonly")) return null;
		const client = this.#client(this.#type.name);
		this.#alert.replaceChildren();
		const fields: Record<string, unknown> = {};
		const faults: FieldFault[] = [];
		for (const e of this.#entries) {
			const name = e.field.name;
			try {
				const value = e.control.read();
				if (e.field.required && value === null) throw "Enter a value";
				// A change sends only what differs. A new record sends each value.
				const same = JSON.stringify(value) === e.start;
				// An untouched box of a new record stays out, so the default of the field wins.
				const skip = value === null || (value === false && same && !e.field.required);
				if (this.#record ? !same : !skip) fields[name] = value;
			} catch (message) {
				if (typeof message !== "string") throw message;
				faults.push({ field: name, message });
			}
		}
		if (this.#fault(faults)) return null;
		const old = this.#record;
		const op = old ? "change" : "add";
		this.#saving = true;
		this.#busy(true);
		try {
			const { rowOf } = await loadRecords();
			const row =
				old && Object.keys(fields).length === 0
					? old
					: rowOf(
							old
								? await client.change(old.id, fields, { ifRevision: old.revision })
								: await client.add(fields),
						);
			this.#record = old ? row : null;
			this.#dirty = false;
			if (this.#type) this.#render(this.#type);
			this.dispatchEvent(
				new CustomEvent("saved", { detail: { row, op }, bubbles: true, composed: true }),
			);
			return row;
		} catch (err) {
			this.#refused(err as Error & { code?: string; details?: { fields?: FieldFault[] } });
			return null;
		} finally {
			this.#saving = false;
			this.#busy(false);
		}
	}

	// A live change does not replace what the person typed. The save then finds the conflict.
	protected override changed(change: RecordChange): void {
		const id = this.getAttribute("record-id");
		if (this.#dirty || this.#saving || !id) return;
		if (change.type === this.getAttribute("records") && change.id !== id) return;
		if (change.action === "changed" || change.action === "reload") this.schedule();
	}

	override attributeChangedCallback(): void {
		this.#dirty = false;
		super.attributeChangedCallback();
	}

	protected async load(gen: number): Promise<void> {
		const id = this.getAttribute("record-id");
		if (!this.#type) this.show("loading");
		const { hub, type } = await this.open();
		const { rowOf } = await loadRecords();
		const record = id ? rowOf(await hub.client(type.name).get(id)) : null;
		// The person can type while the record loads again.
		if (!this.current(gen) || (this.#dirty && record?.id === this.#record?.id)) return;
		this.#client = (to) => hub.client(to);
		this.#type = type;
		this.#record = record;
		this.watch(hub, [type.name]);
		this.#render(type);
		this.show("ready");
	}

	#specs(type: RecordTypeInfo): { field: RecordFieldInfo; label: string; hint?: string }[] {
		const text = this.getAttribute("fields");
		const specs: FieldSpec[] = text ? JSON.parse(text) : type.fields.map((f) => f.name);
		return specs.flatMap((spec) => {
			const s = typeof spec === "string" ? { name: spec } : spec;
			const field = type.fields.find((f) => f.name === s.name);
			return field ? [{ field, label: s.label ?? fieldLabel(field), hint: s.hint }] : [];
		});
	}

	#render(type: RecordTypeInfo): void {
		const readonly = this.hasAttribute("readonly");
		const given = JSON.parse(this.getAttribute("values") ?? "{}") as Record<string, unknown>;
		const form = document.createElement("form");
		form.setAttribute("part", "form");
		form.noValidate = true;
		form.setAttribute("aria-label", type.label);
		this.#alert = document.createElement("div");
		this.#alert.className = "alert";
		this.#alert.setAttribute("role", "alert");
		form.append(this.#alert);
		this.#entries = this.#specs(type).map(({ field, label, hint }) => {
			const id = `field-${field.name}`;
			const named = { ...field, label };
			const saved = this.#record ? this.#record[field.name] : undefined;
			const build = (value: unknown) =>
				control(named, value, {
					id,
					type: type.name,
					disabled: readonly,
					client: this.#client as (type: string) => RecordsClient,
				});
			// A start value from the page counts as a change of a saved record.
			const first = build(saved ?? null);
			const c = field.name in given ? build(given[field.name]) : first;
			const box = document.createElement("div");
			box.setAttribute("part", "field");
			box.dataset.field = field.name;
			const filled = this.hasAttribute("ai") && field.name in given;
			box.toggleAttribute("data-ai", filled);
			const input = document.createElement("div");
			input.setAttribute("part", "input");
			input.append(c.node);
			const error = document.createElement("span");
			error.setAttribute("part", "error");
			error.id = `${id}-error`;
			error.hidden = true;
			// The checkbox has its label around it.
			if (field.type !== "yes_no") {
				const name = document.createElement("label");
				name.setAttribute("part", "label");
				name.id = `${id}-label`;
				name.htmlFor = id;
				name.textContent = field.required ? `${label} *` : label;
				box.append(name);
				c.input.setAttribute("aria-labelledby", name.id);
			}
			box.append(input);
			if (filled) {
				const mark = document.createElement("span");
				mark.setAttribute("part", "ai");
				mark.textContent = " · AI";
				// A checkbox has no label of its own here.
				(box.querySelector(":scope > label") ?? box).append(mark);
			}
			const described = [c.input.getAttribute("aria-describedby")];
			if (hint) {
				const h = document.createElement("span");
				h.setAttribute("part", "hint");
				h.id = `${id}-hint`;
				h.textContent = hint;
				box.append(h);
				described.push(h.id);
			}
			box.append(error);
			described.push(error.id);
			c.input.setAttribute("aria-describedby", described.filter(Boolean).join(" "));
			// ARIA has no required state for the group of a file field.
			const group = field.type === "image" || field.type === "file";
			if (field.required && !group) c.input.setAttribute("aria-required", "true");
			form.append(box);
			return { field, control: c, error, start: read(first) };
		});
		if (!readonly) form.append(this.#actions());
		form.addEventListener("input", () => {
			this.#dirty = true;
		});
		form.addEventListener("change", () => {
			this.#dirty = true;
		});
		form.addEventListener("submit", (e) => {
			e.preventDefault();
			void this.submit();
		});
		this.content.replaceChildren(form);
	}

	#actions(): HTMLElement {
		const actions = document.createElement("div");
		actions.setAttribute("part", "actions");
		const cancel = document.createElement("button");
		cancel.type = "button";
		cancel.textContent = "Cancel";
		cancel.addEventListener("click", () => {
			this.reset();
			this.dispatchEvent(new CustomEvent("cancel", { bubbles: true, composed: true }));
		});
		const save = document.createElement("button");
		save.type = "submit";
		save.textContent = this.getAttribute("submit-label") ?? "Save";
		actions.append(cancel, save);
		return actions;
	}

	#busy(busy: boolean): void {
		const save = this.content.querySelector<HTMLButtonElement>("[type=submit]");
		if (save) save.disabled = busy;
	}

	/** Shows each fault at its field, and puts the focus on the first. False: there is none. */
	#fault(faults: FieldFault[]): boolean {
		const rest = new Map(faults.map((f) => [f.field, f.message]));
		let first: HTMLElement | null = null;
		for (const e of this.#entries) {
			const message = rest.get(e.field.name);
			rest.delete(e.field.name);
			e.error.textContent = message ?? "";
			e.error.hidden = message === undefined;
			e.control.input.toggleAttribute("aria-invalid", false);
			if (message === undefined) continue;
			e.control.input.setAttribute("aria-invalid", "true");
			first ??= e.control.input;
		}
		// A field that the form does not show has its fault at the top.
		if (rest.size) this.#say([...rest].map(([f, m]) => `${f}: ${m}`).join(". "));
		(first?.localName === "t-segment"
			? first.shadowRoot?.querySelector<HTMLElement>("button")
			: first
		)?.focus();
		if (faults.length === 0) return false;
		this.dispatchEvent(
			new CustomEvent("invalid", { detail: { fields: faults }, bubbles: true, composed: true }),
		);
		return true;
	}

	#say(message: string): HTMLElement {
		const text = document.createElement("span");
		text.textContent = message;
		this.#alert.replaceChildren(text);
		return this.#alert;
	}

	#refused(err: Error & { code?: string; details?: { fields?: FieldFault[] } }): void {
		const fields = err.code === "invalid" ? err.details?.fields : undefined;
		if (fields?.length) {
			this.#fault(fields);
			return;
		}
		if (err.code !== "conflict" || !this.#record) {
			this.#say(err.message);
			return;
		}
		const load = document.createElement("button");
		load.type = "button";
		load.textContent = "Load new values";
		load.addEventListener("click", () => {
			this.#dirty = false;
			this.schedule();
		});
		this.#say("This record changed. Load the new values?").append(load);
	}
}

/** The value of a control, as JSON. Null: the control has a fault. */
function read(c: Control): string | null {
	try {
		return JSON.stringify(c.read());
	} catch {
		return null;
	}
}
