import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TMarkdown } from "../../src/elements/t-markdown";
import { installDefaults } from "../../src/runtime/theme";
import "../../src/index";
import { cleanup, mount, ready } from "../helpers/page";

// The live patch of a doc: t-markdown reads its text again and draws again only the blocks
// that changed. The other blocks keep their nodes. The page of a test is the element alone: it
// stands in for doc.md with a fetch that a test changes.

beforeEach(() => installDefaults());
afterEach(cleanup);

const fence = (info: string, body: string) => `\`\`\`${info}\n${body}\n\`\`\``;

const CHART = JSON.stringify({
	mark: "bar",
	x: { field: "day" },
	y: { field: "steps" },
	values: [
		{ day: "Mon", steps: 3 },
		{ day: "Tue", steps: 5 },
	],
});

/** A t-markdown that reads doc.md. `serve` changes the text that the next read gives. */
async function open(text: string) {
	const real = window.fetch;
	let current = text;
	const inits: (RequestInit | undefined)[] = [];
	window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		if (!String(input).endsWith("/doc.md")) return real(input, init);
		inits.push(init);
		return Promise.resolve(new Response(current));
	}) as typeof fetch;
	const el = mount('<t-markdown src="doc.md"></t-markdown>').querySelector(
		"t-markdown",
	) as TMarkdown;
	await ready(el);
	return {
		el,
		inits,
		serve: (next: string) => {
			current = next;
		},
		close: () => {
			window.fetch = real;
		},
	};
}

const inside = (el: Element, selector: string) => el.shadowRoot?.querySelector(selector) ?? null;
const content = (el: Element) => el.shadowRoot?.querySelector('[part="content"]') as HTMLElement;
const blocks = (el: Element) => [...content(el).children].map((n) => n.textContent);

describe("the live patch of a doc", () => {
	it("patch keeps equal blocks", async () => {
		const h = await open("# Title\n\nOne.\n\nTwo.\n\nThree.");
		const [h1, one, two, three] = [...content(h.el).children];
		h.serve("# Title\n\nOne.\n\nTwo changed.\n\nThree.");
		const changes = await h.el.patch();
		expect(changes).toHaveLength(1);
		expect(changes?.[0]).toMatchObject({ kind: "text", label: "Title" });
		const kids = [...content(h.el).children];
		expect(kids[0]).toBe(h1);
		expect(kids[1]).toBe(one);
		expect(kids[2]).not.toBe(two);
		expect(kids[2]?.textContent).toBe("Two changed.");
		expect(kids[3]).toBe(three);
		// The new text comes with no cache.
		expect(h.inits.at(-1)).toMatchObject({ cache: "no-store" });
		h.close();
	});

	it("patch replaces one changed paragraph and labels it by its heading", async () => {
		const h = await open("## Pricing\n\nOld.\n\n## Limits\n\nKeep.");
		h.serve("## Pricing\n\nNew.\n\n## Limits\n\nKeep.");
		const changes = await h.el.patch();
		expect(changes).toEqual([{ kind: "text", label: "Pricing", target: "d1" }]);
		const marked = content(h.el).querySelector('[data-live-target="d1"]');
		expect(marked?.textContent).toBe("New.");
		expect(blocks(h.el)).toEqual(["Pricing", "New.", "Limits", "Keep."]);
		h.close();
	});

	it("a chart block with the same id gets the new spec and keeps its element", async () => {
		const h = await open(`# Chart\n\n${fence("t-chart #rev", CHART)}\n\nAfter.`);
		const chart = inside(h.el, 't-chart[data-block="rev"]') as HTMLElement;
		await ready(chart);
		const spec = JSON.stringify({ ...JSON.parse(CHART), title: "Steps" });
		const { values, ...rest } = JSON.parse(spec) as Record<string, unknown>;
		h.serve(`# Chart\n\n${fence("t-chart #rev", spec)}\n\nAfter.`);
		const changes = await h.el.patch();
		expect(changes).toEqual([{ kind: "block", label: "Chart", target: "rev" }]);
		expect(inside(h.el, 't-chart[data-block="rev"]')).toBe(chart);
		expect(JSON.parse(chart.getAttribute("spec") ?? "")).toEqual(rest);
		expect(JSON.parse(chart.getAttribute("values") ?? "")).toEqual(values);
		await ready(chart);
		expect(blocks(h.el).at(-1)).toBe("After.");
		h.close();
	});

	it("a changed tag gives a new node", async () => {
		const h = await open(`# Blocks\n\n${fence("t-kpi #seats", '{"value":"10","label":"Seats"}')}`);
		const kpi = inside(h.el, 't-kpi[data-block="seats"]');
		h.serve(`# Blocks\n\n${fence("t-card #seats", '{"heading":"Seats"}')}`);
		const changes = await h.el.patch();
		expect(changes).toEqual([{ kind: "block", label: "Blocks", target: "seats" }]);
		expect(inside(h.el, 't-kpi[data-block="seats"]')).toBeNull();
		expect(inside(h.el, 't-card[data-block="seats"]')).not.toBe(kpi);
		h.close();
	});

	it("a new block is inserted and a removed block goes away", async () => {
		const h = await open("# Title\n\nOne.\n\nTwo.\n\nThree.");
		const [, one, , three] = [...content(h.el).children];
		h.serve("# Title\n\nZero.\n\nOne.\n\nThree.");
		const changes = await h.el.patch();
		expect(changes?.map((c) => c.kind).sort()).toEqual(["added", "removed"]);
		expect(changes?.find((c) => c.kind === "removed")?.label).toBe("Title");
		const kids = [...content(h.el).children];
		expect(blocks(h.el)).toEqual(["Title", "Zero.", "One.", "Three."]);
		expect(kids[2]).toBe(one);
		expect(kids[3]).toBe(three);
		h.close();
	});

	it("a kpi row keeps its row and replaces one kpi", async () => {
		const h = await open(
			`# Kpis\n\n${fence("t-kpi #a", '{"value":"1","label":"A"}')}\n\n${fence("t-kpi #b", '{"value":"2","label":"B"}')}\n\nAfter.`,
		);
		const row = content(h.el).firstElementChild?.nextElementSibling as HTMLElement;
		expect(row.getAttribute("part")).toBe("kpi-row");
		const [a, b] = [...row.children];
		h.serve(
			`# Kpis\n\n${fence("t-kpi #a", '{"value":"1","label":"A"}')}\n\n${fence("t-kpi #b", '{"value":"9","label":"B"}')}\n\nAfter.`,
		);
		const changes = await h.el.patch();
		expect(changes).toEqual([{ kind: "block", label: "Kpis", target: "b" }]);
		const next = content(h.el).firstElementChild?.nextElementSibling;
		expect(next).toBe(row);
		expect(row.children[0]).toBe(a);
		expect(row.children[1]).toBe(b);
		expect(b?.getAttribute("value")).toBe("9");
		h.close();
	});

	it("the same text gives null", async () => {
		const h = await open("# Title\n\nOne.");
		expect(await h.el.patch()).toBeNull();
		expect(h.el.getAttribute("data-state")).toBe("ready");
		h.close();
	});

	it("an empty text shows the empty state", async () => {
		const h = await open("# Title\n\nOne.");
		h.serve("");
		const changes = await h.el.patch();
		// The heading and its paragraph go away; the paragraph has the heading as its label.
		expect(changes).toEqual([
			{ kind: "removed", label: "Title", target: "" },
			{ kind: "removed", label: "Title", target: "" },
		]);
		expect(h.el.getAttribute("data-state")).toBe("empty");
		expect(content(h.el).children).toHaveLength(0);
		h.close();
	});
});
