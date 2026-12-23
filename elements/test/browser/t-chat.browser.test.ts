import { page, userEvent } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../src/app/index";
import { probe } from "../../src/app/probe";
import type { TChat } from "../../src/app/t-chat";
import type { ChatFrame, ChatTool } from "../../src/runtime/protocol";
import { FakeSource, fakeChat } from "../helpers/chat";
import { cleanup, fakeTrebi, mount, until } from "../helpers/page";

const option = (harness: string, label: string, status = "ready") => ({
	harness,
	label,
	status,
	models: ["claude-haiku-5-5", "claude-sonnet-5-5"],
	efforts: ["low", "medium"],
});
const thread = {
	thread: "cth_1",
	title: "Oil",
	harness: "claude",
	model: "claude-sonnet-5-5",
	effort: "medium",
	status: "idle",
	updated_at: "2026-12-22T10:00:00Z",
};
const history: ChatFrame[] = [
	{ seq: 1, type: "user", turn: 1, text: "When is the next oil change?" },
	{ seq: 2, type: "assistant", turn: 1, text: "In **March**." },
	{ seq: 3, type: "result", turn: 1, result: { subtype: "success", is_error: false } },
];

let sent: ReturnType<typeof fakeChat>["sent"];
beforeEach(async () => {
	window.history.replaceState(null, "", location.pathname + location.search);
	await page.viewport(390, 800);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	delete document.documentElement.dataset.theme;
});

async function chat(attrs = ""): Promise<TChat> {
	const fake = fakeChat({
		"chat.options": () => ({
			options: [option("claude", "Claude"), option("codex", "Codex", "unsupported")],
			default: { harness: "claude", model: "claude-haiku-5-5", effort: "low" },
			tools: "read",
		}),
		"chat.open": () => thread,
		"chat.history": () => ({ frames: history, next: 3 }),
		"chat.send": () => ({ turn: 2, delivery: "prompted" }),
		"chat.threads": () => ({ threads: [thread] }),
	});
	sent = fake.sent;
	fakeTrebi({ chat: fake.chat });
	const el = mount(`<t-chat ${attrs}></t-chat>`).querySelector("t-chat") as TChat;
	(el.parentElement as HTMLElement).style.cssText = "width: 100%";
	await until(() => sent.some((r) => r.method === "chat.options"));
	await until(() => !(part(el, "textarea") as HTMLTextAreaElement).disabled);
	return el;
}

const part = (el: Element, sel: string) => el.shadowRoot?.querySelector(sel) as HTMLElement;
const all = (el: Element, sel: string) => [
	...(el.shadowRoot?.querySelectorAll<HTMLElement>(sel) ?? []),
];
const button = (el: Element, name: string) =>
	all(el, "button").find((b) => b.textContent === name) as HTMLButtonElement;
const calls = (method: string) =>
	sent.filter((r) => r.method === method).map((r) => (r as { args?: unknown }).args);
const push = (f: Partial<ChatFrame>) => {
	for (const s of FakeSource.all) if (!s.closed) s.push(f);
};
const tool = (t: Partial<ChatTool>): Partial<ChatFrame> => ({
	seq: 10,
	type: "tool",
	turn: 1,
	tool: { id: "tool_1", name: "mcp__app__call", status: "started", kind: "record", ...t },
});

async function ask(el: TChat, text = "Which cars are late?") {
	await userEvent.fill(part(el, "textarea"), text);
	await userEvent.keyboard("{Enter}");
	await until(() => calls("chat.send").length > 0);
}

describe("t-chat", () => {
	it("is hidden and starts nothing while the host has the agent panel", async () => {
		let show = () => {};
		const host = {
			agent: true,
			subscribe: (fn: () => void) => {
				show = fn;
				return () => {};
			},
		};
		const fake = fakeChat({
			"chat.options": () => ({ options: [option("claude", "Claude")], tools: "read" }),
			"chat.open": () => thread,
			"chat.history": () => ({ frames: history, next: 3 }),
		});
		fakeTrebi({ chat: fake.chat }, { host });
		const el = mount('<t-chat thread="cth_1"></t-chat>').querySelector("t-chat") as TChat;
		await new Promise((r) => setTimeout(r, 50));
		expect(el.checkVisibility()).toBe(false);
		expect(fake.sent).toEqual([]);
		host.agent = false;
		show();
		await until(() => fake.sent.some((r) => r.method === "chat.history"));
		expect(el.checkVisibility()).toBe(true);
	});

	it("shows the ready choices in the pickers, and none with pickers=none", async () => {
		const el = await chat();
		const selects = () => all(el, "select") as HTMLSelectElement[];
		await until(() => selects().length === 2);
		// One ready harness needs no picker, and the unsupported one never shows.
		expect(selects().map((s) => s.value)).toEqual(["claude-haiku-5-5", "low"]);
		expect(selects()[0]?.textContent).toBe("Haiku 5.5Sonnet 5.5");
		el.setAttribute("pickers", "none");
		expect(selects()).toHaveLength(0);
	});

	it("opens a thread, streams one Markdown block, ends a tool row, and stops", async () => {
		const el = await chat();
		const events: string[] = [];
		for (const name of ["chat-open", "chat-turn"])
			el.addEventListener(name, () => events.push(name));
		el.data = { car: "c1" };
		await ask(el);
		expect(calls("chat.open")).toEqual([
			{ harness: "claude", model: "claude-haiku-5-5", effort: "low" },
		]);
		expect(calls("chat.send")[0]).toMatchObject({ thread: "cth_1", data: { car: "c1" } });
		expect(el.getAttribute("thread")).toBe("cth_1");
		push({ seq: 1, type: "user", text: "Which cars are late?" });
		expect(all(el, ".user")).toHaveLength(1);
		push(tool({ label: "List the services", effect: "read" }));
		expect(part(el, ".tool").className).toContain("running");
		expect(part(el, ".tool").textContent).toContain("App data · read");
		push(tool({ status: "completed" }));
		expect(part(el, ".tool.done .state svg")).not.toBeNull();
		for (const text of ["Two ", "cars ", "are late."])
			push({ seq: 0, type: "assistant", text, delta: true });
		await until(() =>
			part(el, "t-markdown")?.shadowRoot?.textContent?.includes("Two cars are late."),
		);
		push({ seq: 11, type: "assistant", text: "Two cars are late." });
		expect(all(el, "t-markdown")).toHaveLength(1);
		expect(el.busy).toBe(true);
		button(el, "Stop").click();
		await until(() => calls("chat.interrupt").length === 1);
		expect(button(el, "Stop")).toBeDefined();
		push({
			seq: 12,
			type: "result",
			turn: 1,
			result: { subtype: "interrupted", is_error: false },
		});
		expect(button(el, "Send")).toBeDefined();
		expect(events).toEqual(["chat-open", "chat-turn"]);
		expect(all(el, "select").every((s) => (s as HTMLSelectElement).disabled)).toBe(true);
		expect(part(el, ".picks").title).toBe("The model is fixed for this thread.");
	});

	it("asks before a change, and sends the answer", async () => {
		const el = await chat();
		await ask(el);
		const permission = {
			id: "perm_1",
			tool: "mcp__app__change",
			question: "Change a service?",
			options: ["allow_once", "deny"],
		};
		push({ seq: 3, type: "permission", permission });
		expect(part(el, ".ask").textContent).toContain("Change a service?");
		button(el, "Allow once").click();
		await until(() => calls("chat.answer").length === 1);
		expect(calls("chat.answer")[0]).toEqual({
			thread: "cth_1",
			permission_id: "perm_1",
			decision: "allow_once",
		});
		await until(() => !part(el, ".ask"));
	});

	it("shows the history of its thread and follows from the last seq", async () => {
		const el = await chat(`thread="cth_1"`);
		await until(() => FakeSource.all.length > 0);
		expect(part(el, ".user").textContent).toBe("When is the next oil change?");
		expect(FakeSource.all[0]?.url).toContain("thread=cth_1&after=3");
		await until(() => (part(el, "select") as HTMLSelectElement).disabled);
		expect(all(el, "select").map((s) => (s as HTMLSelectElement).value)).toEqual([
			"claude-sonnet-5-5",
			"medium",
		]);
		// A new stream after a loss attaches the page again.
		await until(() => calls("chat.attach").length === 1);
		const first = FakeSource.all[0] as FakeSource;
		first.onerror?.();
		await until(() => FakeSource.all.filter((s) => !s.closed).length === 2, 4000);
		(FakeSource.all.at(-1) as FakeSource).onopen?.();
		await until(() => calls("chat.attach").length === 2);
	});

	it("runs a page action, and its row has Undo", async () => {
		const app = `<t-app title="Cars" nav='[{"id":"home","label":"Home"},{"id":"cars","label":"Cars"}]'>`;
		const el = await chat();
		(el.parentElement as HTMLElement).innerHTML = `${app}</t-app>`;
		document.querySelector("t-app")?.append(el);
		await ask(el);
		await until(() => calls("chat.attach").length > 0);
		expect(calls("chat.attach").at(-1)).toMatchObject({
			view: "home",
			actions: [{ name: "open_view" }],
		});
		push(tool({ kind: "page", label: "Open a view", effect: "view" }));
		push({
			seq: 0,
			type: "page_action",
			page_call: {
				call_id: "call_1",
				attach_id: `att_${calls("chat.attach").length}`,
				name: "open_view",
				input: { view: "cars" },
			},
		});
		await until(() => calls("chat.page_result").length === 1);
		expect(location.hash).toBe("#/cars");
		// On a phone the chat leaves the screen to the page.
		expect(el.dataset.dock).toBe("bar");
		push(tool({ kind: "page", status: "completed" }));
		expect(part(el, ".tool small").textContent).toBe("Page");
		button(el, "Undo").click();
		expect(location.hash).toBe("#/home");
		expect(el.dataset.dock).toBeUndefined();
		await until(
			() =>
				calls("chat.attach").at(-1) &&
				(calls("chat.attach").at(-1) as { view: string }).view === "home",
		);
	});

	it("fits a phone, with 44 px controls and no serious axe fault in both themes", async () => {
		const el = await chat(`thread="cth_1" list`);
		await until(() => part(el, ".user"));
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
		for (const c of all(el, "button, select, textarea")) {
			if (!c.checkVisibility()) continue;
			const { width, height } = c.getBoundingClientRect();
			expect(Math.min(width, height), c.outerHTML).toBeGreaterThanOrEqual(44);
		}
		for (const theme of ["light", "dark"]) {
			document.documentElement.dataset.theme = theme;
			document.body.style.background = "var(--t-background)";
			const { findings } = await probe({ targets: false, axe: true });
			expect(findings.filter((f) => f.impact === "serious" || f.impact === "critical")).toEqual([]);
		}
		document.body.style.background = "";
	});
});
