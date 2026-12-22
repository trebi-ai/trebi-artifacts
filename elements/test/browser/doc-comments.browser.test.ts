import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DataRegistry } from "../../src/data/registry";
import { DocViewer } from "../../src/doc/doc";
import type { TMarkdown } from "../../src/elements/t-markdown";
import { installDefaults } from "../../src/runtime/theme";
import "../../src/index";
import { FakeHost } from "../helpers/host";
import { cleanup, mount, ready, until } from "../helpers/page";

// The comment mode of the doc viewer: a selection of text shows Comment and posts a text anchor,
// a click on a block posts the block, and the keys reach the host. The marks of the comments
// carry their state. The test plays the host with a FakeHost.

const doc = `# Q4 memo

Renewals carry most of the growth. New business is flat.

\`\`\`t-kpi #seats
{"value":"12","label":"Seats"}
\`\`\`
`;

const viewers: DocViewer[] = [];

beforeEach(() => installDefaults());
afterEach(() => {
	for (const v of viewers.splice(0)) v.stop();
	cleanup();
});

/** Renders the doc and starts the viewer on a host that lists these comments. */
async function render(
	comments: Record<string, unknown>[] = [],
): Promise<{ md: TMarkdown; host: FakeHost }> {
	DataRegistry.install(document);
	const host = new FakeHost(["comments"], (f) =>
		f.capability === "comments" && f.method === "list" ? { result: { comments } } : { result: {} },
	);
	host.install();
	const md = mount("<t-markdown></t-markdown>").querySelector("t-markdown") as TMarkdown;
	md.markdown = doc;
	await ready(md);
	const viewer = new DocViewer(md, host.runtime);
	viewer.start();
	viewers.push(viewer);
	return { md, host };
}

const content = (md: TMarkdown) =>
	md.shadowRoot?.querySelector<HTMLElement>('[part="content"]') as HTMLElement;

/** Selects a part of the text of the first paragraph and tells the document that the selection changed. */
function select(md: TMarkdown, start: number, end: number): void {
	const node = content(md).querySelector("p")?.firstChild as Node;
	const sel = getSelection();
	sel?.collapse(node, start);
	sel?.extend(node, end);
	document.dispatchEvent(new Event("selectionchange"));
}

/** The Comment button of a selection, when it shows. */
const pickButton = () =>
	[...document.body.children].find((e) => e.tagName === "BUTTON" && e.textContent === "Comment") as
		| HTMLButtonElement
		| undefined;

const picks = (host: FakeHost) => host.sent("event", "comment.pick").map((f) => f.data);

describe("comment mode of the doc viewer", () => {
	it("a selection of text shows Comment, and the button posts the quote with the text around it", async () => {
		const { md, host } = await render();
		select(md, 0, 4);
		await new Promise((r) => setTimeout(r, 50));
		expect(pickButton()).toBeUndefined();
		host.send("comment.mode", { on: true });
		// "most of the growth" in "Renewals carry most of the growth. New business is flat."
		select(md, 15, 33);
		await until(() => pickButton() !== undefined);
		expect(picks(host)).toEqual([]);
		pickButton()?.click();
		expect(picks(host)).toEqual([
			{
				anchor: {
					quote: "most of the growth",
					prefix: "Renewals carry ",
					suffix: ". New business is flat.",
				},
			},
		]);
		expect(pickButton()).toBeUndefined();
		// A collapsed selection shows no button.
		host.send("comment.mode", { on: false });
		select(md, 15, 33);
		await new Promise((r) => setTimeout(r, 50));
		expect(pickButton()).toBeUndefined();
	});

	it("a click on a block posts the block for a comment, and the page does not get the click", async () => {
		const { md, host } = await render();
		let clicks = 0;
		content(md).addEventListener("click", () => clicks++);
		const kpi = content(md).querySelector("[data-block=seats]") as HTMLElement;
		host.send("comment.mode", { on: true });
		kpi.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
		expect(picks(host)).toEqual([{ anchor: { block: "seats" } }]);
		expect(clicks).toBe(0);
		// A click on the text makes no pick, and the page gets it out of comment mode.
		content(md)
			.querySelector("p")
			?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
		expect(picks(host)).toHaveLength(1);
		host.send("comment.mode", { on: false });
		content(md)
			.querySelector("p")
			?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
		expect(clicks).toBe(1);
	});

	it("a pending comment has a mark with its state, and a click on a mark still names the comment", async () => {
		const quote = "most of the growth";
		const { md, host } = await render([
			{
				id: "c1",
				anchor: { quote, prefix: "Renewals carry " },
				state: "pending",
				text: "Which part?",
			},
			{ id: "c2", anchor: { block: "seats" }, state: "open", text: "A source." },
		]);
		await until(() => content(md).querySelector("mark[data-comment=c1]") !== null);
		const mark = content(md).querySelector("mark[data-comment=c1]") as HTMLElement;
		expect(mark.dataset.state).toBe("pending");
		expect(getComputedStyle(mark).textDecorationStyle).toBe("dashed");
		expect(content(md).querySelector("[data-block=seats]")?.getAttribute("data-commented")).toBe(
			"c2",
		);
		host.send("comment.mode", { on: true });
		mark.dispatchEvent(
			new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }),
		);
		expect(host.sent("event", "comment.focus").map((f) => f.data)).toEqual([{ comment: "c1" }]);
		expect(picks(host)).toEqual([]);
	});

	it("a plain c key posts comment.key, and Escape posts it in comment mode only", async () => {
		const { host } = await render();
		document.dispatchEvent(
			new KeyboardEvent("keydown", { key: "c", bubbles: true, cancelable: true }),
		);
		expect(host.sent("event", "comment.key").map((f) => f.data)).toEqual([{ key: "c" }]);
		document.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
		);
		expect(host.sent("event", "comment.key")).toHaveLength(1);
		host.send("comment.mode", { on: true });
		document.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
		);
		expect(host.sent("event", "comment.key").map((f) => f.data)).toEqual([
			{ key: "c" },
			{ key: "Escape" },
		]);
	});
});
