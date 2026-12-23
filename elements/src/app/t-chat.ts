// The chat of an app. See "App chat" in contract/CONTRACT.md.
import { actions, type TMarkdown } from "@trebi/elements";
import type { ChatCap } from "../runtime/capabilities";
import type { ChatChoice, ChatFrame, ChatOptions, ChatTool, PageCall } from "../runtime/protocol";
import { KitElement } from "./base";
import { icon } from "./icons";
import { pageActionsReady } from "./page-actions";
import { DESKTOP_MIN, PHONE_MAX, TABS_HEIGHT } from "./sizes";
import type { TApp } from "./t-app";
import type { TSheet } from "./t-sheet";

const PAGE = 500;
const PICKS = ["harness", "model", "effort"] as const;
const OK = new Set(["done", "completed"]);
const FAILED = new Set(["error", "failed", "denied", "cancelled"]);
const HINTS: Record<string, (name: string) => string> = {
	login_required: (name) => `Log in to ${name} on this machine`,
	not_installed: (name) => `Install ${name} on this machine`,
	not_configured: (name) => `Set up ${name} on this machine`,
};

const STYLE = `
:host { display: flex; height: var(--t-chat-height, 600px); min-height: 320px; }
.threads { order: -1; display: none; flex: none; flex-direction: column; gap: 4px; width: 220px; margin-right: 12px; padding-right: 8px; overflow-y: auto; border-right: 1px solid var(--t-border); }
t-sheet .threads { display: flex; width: auto; margin: 0; padding: 0; border: 0; }
.threads button { justify-content: flex-start; flex: none; text-align: left; border-color: transparent; background: none; overflow-wrap: anywhere; }
.threads button[aria-current] { background: var(--t-accent-soft); font-weight: 600; }
.main { display: flex; flex: 1; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.head, .picks, .composer, .tool, .ask div { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.picks { flex: 1; min-width: 0; justify-content: flex-end; }
/* WebKit ignores the height of a native select. */
select { appearance: none; max-width: 160px; min-height: 32px; padding: 4px 24px 4px 10px; font-size: 13px; background: linear-gradient(45deg, transparent 50%, var(--t-muted-foreground) 50%) right 12px center / 4px 4px no-repeat, linear-gradient(135deg, var(--t-muted-foreground) 50%, transparent 50%) right 8px center / 4px 4px no-repeat var(--t-background); }
.dock { display: none; }
.log { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 12px; overscroll-behavior: contain; }
.log > * { flex: none; }
.user { align-self: flex-end; max-width: 85%; padding: 8px 12px; background: var(--t-primary); color: var(--t-primary-foreground); border-radius: 14px 14px 4px 14px; white-space: pre-wrap; overflow-wrap: anywhere; }
.tool, .ask { padding: 8px 12px; border: 1px solid var(--t-border); border-radius: var(--t-radius); font-size: 13px; }
.tool span:nth-child(2) { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tool small { padding: 2px 6px; border: 1px solid var(--t-border-strong); border-radius: 4px; font-size: 11px; text-transform: uppercase; }
.state { display: inline-flex; width: 18px; height: 18px; color: var(--t-ok); }
.failed .state { color: var(--t-fail); }
.running .state::after { content: ""; width: 14px; height: 14px; margin: 2px; border: 2px solid var(--t-border-strong); border-top-color: var(--t-primary); border-radius: 50%; animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .running .state::after { animation: none; } }
.ask { display: flex; flex-direction: column; gap: 8px; border-color: var(--t-wait); }
.error { margin: 0; color: var(--t-fail); overflow-wrap: anywhere; }
.note, ::slotted([slot="empty"]) { margin: 0; font-size: 13px; color: var(--t-muted-foreground); }
textarea { flex: 1; width: 0; min-height: 44px; max-height: 160px; resize: none; field-sizing: content; }
.composer button { min-height: 44px; }
.composer .send { background: var(--t-primary); border-color: transparent; color: var(--t-primary-foreground); font-weight: 600; }
@media (min-width: ${DESKTOP_MIN}px) {
	:host([list]) .threads { display: flex; }
	:host([list]) .chats { display: none; }
}
@media (max-width: 639px) {
	button, select { min-height: 44px; min-width: 44px; }
	select, textarea { font-size: 16px; }
	.picks { flex-basis: 100%; justify-content: flex-start; }
	.picks:empty { display: none; }
}
:host([data-dock]) { position: fixed; z-index: 3; visibility: visible; left: 0; right: 0; bottom: ${TABS_HEIGHT}px; height: auto; max-height: 70dvh; min-height: 0; padding: 8px 16px; background: var(--t-panel); border-top: 1px solid var(--t-border-strong); border-radius: 16px 16px 0 0; box-shadow: var(--t-overlay-shadow); }
:host([data-dock="sheet"]) { height: 70dvh; }
:host([data-dock]) .dock { display: inline-flex; }
:host([data-dock="sheet"]) .dock svg { transform: rotate(0); }
.dock svg { transform: rotate(180deg); }
:host([data-dock="bar"]) .log > :not(:last-child), :host([data-dock="bar"]) .picks, :host([data-dock="bar"]) .note { display: none; }
:host([data-dock="bar"]) .log { flex: none; max-height: 64px; }
:host([data-dock]) .chats { display: none; }
.head b { font-size: 13px; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	cls = "",
	...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
	const node = document.createElement(tag);
	if (cls) node.className = cls;
	node.append(...children);
	return node;
};

const button = (text: string, run: () => void, cls = ""): HTMLButtonElement => {
	const b = el("button", cls, text);
	b.type = "button";
	b.addEventListener("click", run);
	return b;
};

/** "claude-haiku-5-5" reads as "Haiku 5.5". */
const named = (id: string): string => {
	const name = id.replace(/^claude-/, "").replace(/-(\d+)-(\d+)$/, " $1.$2");
	return name.charAt(0).toUpperCase() + name.slice(1);
};

type Markdown = { el: TMarkdown; text: string; drawn: Promise<unknown> };

/** A thread of an app: the messages, the tool rows, the questions, and the composer. */
export class TChat extends KitElement {
	static observedAttributes = ["thread", "placeholder", "list", "pickers"];
	/** Goes with each message, for example the record in view. */
	data: unknown;
	#chat: ChatCap | null = null;
	#options: ChatOptions | null = null;
	#thread = "";
	#busy = false;
	#locked = false;
	/** The host of the app page has its own chat. */
	#away = false;
	#stops: (() => void)[] = [];
	#gen = 0;
	#tools = new Map<string, HTMLElement>();
	#asks = new Map<string, HTMLElement>();
	/** The texts that show before their user frame arrives. */
	#sent: string[] = [];
	#undos: (() => void)[] = [];
	#stream: Markdown | null = null;
	#listen: AbortController | null = null;

	readonly #threads = el("nav", "threads");
	readonly #sheet = document.createElement("t-sheet") as TSheet;
	readonly #heading = el("b");
	readonly #picks = el("div", "picks");
	readonly #selects = {
		harness: el("select"),
		model: el("select"),
		effort: el("select"),
	};
	readonly #log = el("div", "log");
	readonly #empty = el("slot");
	readonly #note = el("p", "note");
	readonly #input = el("textarea");
	readonly #send = button("Send", () => (this.#busy ? void this.stop() : this.#submit()), "send");
	readonly #phone = matchMedia(`(max-width: ${PHONE_MAX}px)`);

	constructor() {
		super(STYLE);
		const header = el("slot");
		header.name = "header";
		header.append(this.#heading);
		this.#empty.name = "empty";
		this.#empty.append(el("p", "note", "Ask a question to start."));
		this.#threads.setAttribute("aria-label", "Chats");
		this.#sheet.setAttribute("heading", "Chats");
		this.#sheet.addEventListener("close", () => this.root.append(this.#threads));
		const chats = button(
			"Chats",
			() => {
				this.#sheet.append(this.#threads);
				this.#sheet.show(chats);
			},
			"chats",
		);
		const dock = button("", () => {
			this.dataset.dock = this.dataset.dock === "bar" ? "sheet" : "bar";
		});
		dock.className = "dock";
		dock.setAttribute("aria-label", "Open or close the chat");
		dock.append(icon("chevron-down"));
		for (const key of PICKS) {
			const select = this.#selects[key];
			select.setAttribute("aria-label", key === "harness" ? "AI" : named(key));
			select.addEventListener("change", () => this.#renderPicks());
		}
		this.#log.setAttribute("role", "log");
		this.#log.setAttribute("aria-live", "polite");
		this.#log.setAttribute("aria-label", "Messages");
		this.#log.tabIndex = 0;
		this.#input.rows = 1;
		this.#input.setAttribute("aria-label", "Message");
		this.#input.addEventListener("keydown", (e) => {
			if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
			e.preventDefault();
			if (!this.#busy) this.#submit();
		});
		this.addEventListener("keydown", (e) => {
			if (e.key !== "Escape" || !this.#busy) return;
			e.preventDefault();
			void this.stop();
		});
		const main = el(
			"div",
			"main",
			el("div", "head", header, chats, this.#picks, dock),
			this.#log,
			this.#empty,
			el("div", "composer", this.#input, this.#send),
			this.#note,
		);
		// An empty title stops the tooltip that the title attribute of the chat would give.
		main.title = "";
		this.#threads.title = "";
		this.root.append(this.#threads, main, this.#sheet);
		chats.hidden = true;
	}

	get busy(): boolean {
		return this.#busy;
	}

	connectedCallback(): void {
		// A page can set data before the element is defined.
		if (Object.hasOwn(this, "data")) {
			const { data } = this;
			delete (this as { data?: unknown }).data;
			this.data = data;
		}
		const title = this.#app()?.title;
		this.#heading.textContent = title ? `Ask ${title}` : "Chat";
		this.#listen = new AbortController();
		const { signal } = this.#listen;
		this.#app()?.addEventListener("route", () => void this.#attach(), { signal });
		this.#phone.addEventListener("change", () => delete this.dataset.dock, { signal });
		this.#input.placeholder = this.getAttribute("placeholder") ?? "Ask a question";
		const host = window.trebi?.host;
		const show = () => {
			const was = this.#away;
			this.#away = !!host?.agent;
			// A page can hide its chat too, so change the attribute only for the host.
			if (was || this.#away) this.hidden = this.#away;
			if (this.#away) this.#reset();
			else void this.#start();
		};
		const stop = host?.subscribe(show);
		if (stop) signal.addEventListener("abort", stop);
		show();
	}

	disconnectedCallback(): void {
		this.#listen?.abort();
		this.#reset();
	}

	attributeChangedCallback(name: string): void {
		if (name === "placeholder")
			this.#input.placeholder = this.getAttribute(name) ?? "Ask a question";
		else if (name === "pickers") this.#renderPicks();
		else if (name === "list") void this.#renderThreads();
		else if (this.#chat && (this.getAttribute("thread") ?? "") !== this.#thread) void this.#load();
	}

	async send(text: string): Promise<void> {
		const chat = this.#chat;
		if (!chat || this.#away || !text.trim() || this.#send.disabled) return;
		const gen = this.#gen;
		const bubble = this.#add(el("div", "user", text));
		this.#sent.push(text);
		this.#setBusy(true);
		try {
			if (!this.#thread) {
				const title = this.getAttribute("title") ?? undefined;
				const opened = await chat.open({ ...this.#choice(), title });
				if (gen !== this.#gen) return;
				this.#follow(opened.thread, 0);
			}
			await chat.send(this.#thread, text, { data: this.data });
			this.#locked = true;
			this.#renderPicks();
		} catch (err) {
			if (gen !== this.#gen) return;
			bubble.remove();
			this.#sent.pop();
			this.#input.value ||= text;
			this.#setBusy(false);
			this.#fail(err);
		}
	}

	async stop(): Promise<void> {
		if (this.#thread) await this.#chat?.interrupt(this.#thread).catch((e) => this.#fail(e));
	}

	newThread(): void {
		this.#reset();
		this.removeAttribute("thread");
		this.#renderPicks();
		void this.#renderThreads();
		this.#input.focus();
	}

	#submit(): void {
		const text = this.#input.value.trim();
		if (!text || this.#send.disabled) return;
		this.#input.value = "";
		void this.send(text);
	}

	async #start(): Promise<void> {
		try {
			this.#chat ??= (await window.trebi?.use("chat")) ?? null;
			if (!this.#chat) throw new Error("This app has no chat");
			this.#options = await this.#chat.options();
		} catch (err) {
			this.#disable(true);
			this.#fail(err);
			return;
		}
		const ready = this.#options.options.filter((o) => o.status === "ready");
		this.#disable(ready.length === 0);
		this.#note.textContent = this.#options.options
			.flatMap((o) => HINTS[o.status]?.(o.label) ?? [])
			.join(". ");
		await this.#load();
	}

	#disable(off: boolean): void {
		this.#input.disabled = off;
		this.#send.disabled = off;
	}

	#reset(): void {
		this.#gen++;
		for (const stop of this.#stops.splice(0)) stop();
		this.#thread = "";
		this.#locked = false;
		this.#stream = null;
		this.#sent = [];
		this.#undos = [];
		this.#tools.clear();
		this.#asks.clear();
		this.#log.replaceChildren();
		this.#empty.hidden = false;
		this.#setBusy(false);
	}

	/** Shows the thread of the attribute, and follows it. */
	async #load(): Promise<void> {
		if (this.#away) return;
		const chat = this.#chat as ChatCap;
		const thread = this.getAttribute("thread") ?? "";
		this.#reset();
		this.#renderPicks();
		const gen = this.#gen;
		void this.#renderThreads();
		if (!thread) return;
		try {
			const opened = await chat.open({ thread });
			let after = 0;
			for (;;) {
				const { frames } = await chat.history(thread, { after, limit: PAGE });
				if (gen !== this.#gen) return;
				for (const f of frames) this.#frame(f, false);
				after = frames.at(-1)?.seq ?? after;
				if (frames.length < PAGE) break;
			}
			this.#locked = true;
			this.#renderPicks(opened);
			this.#follow(thread, after);
		} catch (err) {
			if (gen === this.#gen) this.#fail(err);
		}
	}

	#follow(thread: string, after: number): void {
		this.#thread = thread;
		this.setAttribute("thread", thread);
		let lost = false;
		this.#stops.push(
			(this.#chat as ChatCap).follow(thread, {
				after,
				onFrame: (f) => this.#frame(f, true),
				onState: (s) => {
					// Trebi can restart and lose the attached page.
					if (s === "retry") lost = true;
					else if (s === "open" && lost) {
						lost = false;
						void this.#attach();
					}
				},
			}),
		);
		this.emit("chat-open", { thread });
		void this.#attach();
	}

	#app(): TApp | null {
		return this.closest<TApp>("t-app") ?? document.querySelector<TApp>("t-app");
	}

	// Lets the AI move the page. A chat with no tools has no page actions.
	async #attach(): Promise<void> {
		const gen = this.#gen;
		await pageActionsReady;
		const thread = this.#thread;
		if (gen !== this.#gen || !thread || this.#options?.tools === "none") return;
		const route = this.#app()?.route;
		const stop = (this.#chat as ChatCap).attach(thread, {
			actions: actions.list(),
			view: route && [route.view, route.id].filter(Boolean).join("/"),
			onCall: (call) => this.#run(call),
		});
		// The last stop function removes the attachment.
		this.#stops.push(stop);
	}

	async #run(call: PageCall) {
		const before = location.hash;
		const result = await actions.run(call.name, call.input);
		if (result.undo) this.#undos.push(result.undo);
		if (location.hash !== before && this.#phone.matches) this.dataset.dock = "bar";
		return result;
	}

	#frame(f: ChatFrame, live: boolean): void {
		if (f.type === "user") {
			const at = this.#sent.indexOf(f.text ?? "");
			if (at >= 0) this.#sent.splice(at, 1);
			else this.#add(el("div", "user", f.text ?? ""));
			this.#stream = null;
		} else if (f.type === "assistant") this.#say(f.text ?? "", f.delta === true);
		else if (f.type === "tool" && f.tool) this.#tool(f.tool);
		else if (f.type === "permission" && f.permission) {
			const { id, question, label } = f.permission;
			const card = el("div", "ask", el("span", "", question || label || ""));
			const answer = (decision: "allow_once" | "deny") => () =>
				void this.#chat
					?.answer(this.#thread, id, decision)
					.then(() => card.remove())
					.catch((e) => this.#fail(e));
			card.append(
				el("div", "", button("Allow once", answer("allow_once")), button("Deny", answer("deny"))),
			);
			this.#asks.set(id, this.#add(card));
		} else if (f.type === "answer" && f.answer) this.#asks.get(f.answer.permission_id)?.remove();
		else if (f.type === "result" || f.type === "error") {
			this.#end();
			if (f.error) this.#fail(f.error, live);
			if (!live) return;
			if (f.result)
				this.emit("chat-turn", { thread: this.#thread, turn: f.turn, result: f.result });
			void this.#renderThreads();
			return;
		} else return;
		this.#setBusy(true);
	}

	#end(): void {
		this.#stream = null;
		for (const row of this.#tools.values())
			if (row.classList.contains("running")) row.className = "tool failed";
		for (const card of this.#asks.values()) card.remove();
		this.#setBusy(false);
	}

	#say(text: string, delta: boolean): void {
		const md = this.#stream;
		const full = delta ? (md?.text ?? "") + text : text;
		if (!delta) this.#stream = null;
		if (!full.trim()) return;
		if (!md) {
			const block = document.createElement("t-markdown") as TMarkdown;
			block.markdown = full;
			const stick = this.#atEnd();
			this.#add(block);
			// The block grows when it draws.
			void block.settled().then(() => stick && this.#toEnd());
			if (delta) this.#stream = { el: block, text: full, drawn: block.settled() };
			return;
		}
		md.text = full;
		md.drawn = md.drawn.then(async () => {
			const stick = this.#atEnd();
			await md.el.patch(md.text);
			if (stick) this.#toEnd();
		});
	}

	#tool(tool: ChatTool): void {
		let row = this.#tools.get(tool.id);
		if (!row) {
			const kind =
				tool.kind === "page"
					? "Page"
					: `App data · ${tool.effect === "write" || tool.effect === "destructive" ? "change" : "read"}`;
			row = el(
				"div",
				"tool",
				el("span", "state"),
				el("span", "", tool.label ?? tool.name),
				el("small", "", kind),
			);
			this.#tools.set(tool.id, row);
			this.#add(row);
			this.#stream = null;
		}
		const state = OK.has(tool.status) ? "done" : FAILED.has(tool.status) ? "failed" : "running";
		if (row.classList.contains(state)) return;
		row.className = `tool ${state}`;
		const mark = row.firstElementChild as HTMLElement;
		mark.setAttribute("aria-label", state);
		mark.setAttribute("role", "img");
		mark.replaceChildren(...(state === "running" ? [] : [icon(state === "done" ? "check" : "x")]));
		// The page ran the action before Trebi ends its row.
		const undo = state === "done" && tool.kind === "page" ? this.#undos.shift() : undefined;
		if (!undo) return;
		const back = button("Undo", () => {
			undo();
			back.disabled = true;
			delete this.dataset.dock;
		});
		row.append(back);
	}

	#fail(err: unknown, tell = true): void {
		const { code = "unavailable", message = String(err) } = err as {
			code?: string;
			message?: string;
		};
		this.#add(el("p", "error", message));
		if (tell) this.emit("chat-error", { code, message });
	}

	#atEnd(): boolean {
		const { scrollHeight, scrollTop, clientHeight } = this.#log;
		return scrollHeight - scrollTop - clientHeight < 40;
	}

	#toEnd(): void {
		this.#log.scrollTop = this.#log.scrollHeight;
	}

	#add(node: HTMLElement): HTMLElement {
		const stick = this.#atEnd() || node.className === "user";
		this.#log.append(node);
		this.#empty.hidden = true;
		if (stick) this.#toEnd();
		return node;
	}

	#setBusy(busy: boolean): void {
		if (busy === this.#busy) return;
		this.#busy = busy;
		this.#send.textContent = busy ? "Stop" : "Send";
		this.#send.setAttribute("aria-label", busy ? "Stop the answer" : "Send");
	}

	#choice(): ChatChoice | Record<string, never> {
		if (!this.#options || this.#options.fixed) return {};
		const { harness, model, effort } = this.#selects;
		return {
			harness: harness.value,
			model: model.value || undefined,
			effort: effort.value || undefined,
		};
	}

	/** Fills the pickers. A thread gives its own choice. */
	#renderPicks(thread?: ChatChoice): void {
		const options = this.#options;
		if (!options) return;
		const ready = options.options.filter((o) => o.status === "ready");
		const shown: HTMLSelectElement[] = [];
		const fill = (key: (typeof PICKS)[number], values: string[], label: (v: string) => string) => {
			const select = this.#selects[key];
			const wanted = [
				thread?.[key],
				select.value,
				this.getAttribute(key),
				options.default?.[key],
			].find((v) => v && values.includes(v));
			select.replaceChildren(...values.map((v) => new Option(label(v), v)));
			if (wanted) select.value = wanted;
			select.disabled = this.#locked;
			if (values.length > 1) shown.push(select);
		};
		fill(
			"harness",
			ready.map((o) => o.harness),
			(v) => ready.find((o) => o.harness === v)?.label ?? v,
		);
		const picked = ready.find((o) => o.harness === this.#selects.harness.value);
		fill("model", picked?.models ?? [], named);
		fill("effort", picked?.efforts ?? [], named);
		const none = options.fixed || this.getAttribute("pickers") === "none";
		this.#picks.replaceChildren(...(none ? [] : shown));
		this.#picks.title = this.#locked ? "The model is fixed for this thread." : "";
	}

	async #renderThreads(): Promise<void> {
		const chats = this.root.querySelector<HTMLElement>(".chats") as HTMLElement;
		chats.hidden = !this.hasAttribute("list");
		if (chats.hidden || !this.#chat) return;
		const threads = await this.#chat.threads().catch(() => []);
		const item = (title: string, id: string) => {
			const b = button(title, () => {
				this.#sheet.close();
				if (id) this.setAttribute("thread", id);
				else this.newThread();
			});
			if (id && id === this.#thread) b.setAttribute("aria-current", "true");
			return b;
		};
		this.#threads.replaceChildren(
			item("New chat", ""),
			...threads.map((t) => item(t.title || "Chat", t.thread)),
		);
	}
}
