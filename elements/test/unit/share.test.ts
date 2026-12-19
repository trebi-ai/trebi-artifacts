import { describe, expect, it, vi } from "vitest";
import {
	copyText,
	listShares,
	renderPopover,
	type Share,
	type ShareScope,
} from "../../src/host/share";

/** A stand-in for a node of host.html. There is no DOM in node. */
interface FakeNode {
	tag: string;
	className: string;
	textContent: string;
	children: FakeNode[];
	dataset: Record<string, string>;
	attrs: Record<string, string>;
	type: string;
	name: string;
	value: string;
	checked: boolean;
	disabled: boolean;
	href: string;
	style: { cssText: string };
	append(...nodes: (FakeNode | string)[]): void;
	appendChild(node: FakeNode): void;
	replaceChildren(...nodes: FakeNode[]): void;
	setAttribute(name: string, value: string): void;
	select(): void;
	remove(): void;
}

/** Makes a document whose execCommand answers ok. The clipboard is missing unless given. */
function fakeDocument(
	execOk = true,
	clipboard?: { writeText(text: string): Promise<void> },
): {
	doc: Document;
	body: FakeNode;
	copied: string[];
} {
	const make = (tag: string): FakeNode => {
		const node: FakeNode = {
			tag,
			className: "",
			textContent: "",
			children: [],
			dataset: {},
			attrs: {},
			type: "",
			name: "",
			value: "",
			checked: false,
			disabled: false,
			href: "",
			style: { cssText: "" },
			append(...nodes) {
				for (const n of nodes)
					node.children.push(typeof n === "string" ? { ...make("#text"), textContent: n } : n);
			},
			appendChild(child) {
				node.children.push(child);
			},
			replaceChildren(...nodes) {
				node.children = nodes;
			},
			setAttribute(name, value) {
				node.attrs[name] = value;
			},
			select() {},
			remove() {},
		};
		return node;
	};
	const body = make("body");
	const doc = {
		createElement: make,
		body,
		defaultView: { navigator: clipboard ? { clipboard } : {} },
		execCommand: (cmd: string) => cmd === "copy" && execOk,
	} as unknown as Document;
	return { doc, body, copied: [] };
}

/** The text of a node and of its children, in order. */
function textOf(node: FakeNode): string {
	return node.textContent + node.children.map(textOf).join("");
}

/** Each node of the tree that has the class. */
function withClass(node: FakeNode, name: string): FakeNode[] {
	return withAll(node, (n) => n.className.split(" ").includes(name));
}

/** Each node of the tree that has the tag. */
function withTag(node: FakeNode, tag: string): FakeNode[] {
	return withAll(node, (n) => n.tag === tag);
}

/** Each node of the tree that passes the test. */
function withAll(node: FakeNode, test: (n: FakeNode) => boolean): FakeNode[] {
	const out: FakeNode[] = [];
	const walk = (n: FakeNode) => {
		if (test(n)) out.push(n);
		n.children.forEach(walk);
	};
	walk(node);
	return out;
}

const tailnet: ShareScope = {
	scope: "tailnet",
	label: "Tailnet link",
	detail: "Opens on each device of your Tailscale network",
	available: true,
};
const publicOff: ShareScope = {
	scope: "public",
	label: "Public link",
	detail: "Anyone with the link can read it",
	available: false,
	reason: "Needs OverSire Cloud",
};

function render(shares: Share[], latest = true): FakeNode {
	const { doc } = fakeDocument();
	const root = (doc as unknown as { createElement(tag: string): FakeNode }).createElement("div");
	(root as unknown as { ownerDocument: Document }).ownerDocument = doc;
	renderPopover(root as unknown as HTMLElement, {
		scopes: [tailnet, publicOff],
		shares,
		version: 2,
		latest,
	});
	return root;
}

const share = (id: string, version: number, createdAt = "2026-12-18T10:00:00Z"): Share => ({
	id,
	url: `http://mbp.tail8ed2.ts.net:7690/share/${id}`,
	version,
	createdAt,
});

describe("the popover of the share", () => {
	it("an available scope is the heading, and a scope that is off shows its reason with no button", () => {
		const root = render([]);
		const heading = root.children.find((c) => c.tag === "h2");
		expect(heading && textOf(heading)).toBe("Tailnet link");
		const line = root.children.find((c) => c.tag === "p");
		expect(line && textOf(line)).toBe("Opens on each device of your Tailscale network");
		const off = withClass(root, "off");
		expect(off).toHaveLength(1);
		expect(textOf(off[0] as FakeNode)).toContain("Public link");
		expect(textOf(off[0] as FakeNode)).toContain("Needs OverSire Cloud");
		expect(withClass(off[0] as FakeNode, "x")).toHaveLength(0);
		expect(off[0]?.children.some((c) => c.tag === "button")).toBe(false);
		// No share yet: the button makes one.
		const make = withAll(root, (n) => n.dataset.share === "make")[0];
		expect(make && textOf(make)).toBe("Share link");
	});

	it("the toggle is Latest or Only v<n> of the open page", () => {
		const latest = render([], true);
		const radios = (n: FakeNode) => withTag(n, "input");
		expect(radios(latest).map((r) => [r.value, r.checked])).toEqual([
			["latest", true],
			["version", false],
		]);
		const only = render([], false);
		expect(radios(only).map((r) => [r.value, r.checked])).toEqual([
			["latest", false],
			["version", true],
		]);
		const labels = withTag(only, "label");
		expect(textOf(labels[1] as FakeNode)).toContain("Only v2");
	});

	it("the link shows the share of the choice, with Copy", () => {
		const root = render([share("s1", 0)]);
		const link = withClass(root, "link")[0] as FakeNode;
		const a = link.children.find((c) => c.tag === "a") as FakeNode;
		expect(a.href).toBe("http://mbp.tail8ed2.ts.net:7690/share/s1");
		const copy = link.children.find((c) => c.dataset.share === "copy");
		expect(copy && textOf(copy)).toBe("Copy");
		// Only v2 with no share of that version: the button makes one.
		const only = render([share("s1", 0)], false);
		const make = withAll(only, (n) => n.dataset.share === "make")[0];
		expect(make && textOf(make)).toBe("Share link");
	});

	it("the footer gives the count and the date of the oldest share, with Revoke for each", () => {
		expect(textOf(withClass(render([]), "foot")[0] as FakeNode)).toBe("0 shares");
		const one = textOf(withClass(render([share("s1", 0)]), "foot")[0] as FakeNode);
		expect(one).toContain("1 share · made 18 Dec");
		const two = withClass(
			render([share("s2", 2, "2026-12-19T10:00:00Z"), share("s1", 0)]),
			"foot",
		)[0] as FakeNode;
		expect(textOf(two)).toContain("2 shares · made 18 Dec");
		expect(withAll(two, (n) => n.dataset.share === "revoke")).toHaveLength(2);
	});
});

describe("listShares", () => {
	it("drops the shares that the host ended", async () => {
		vi.stubGlobal("location", { href: "http://127.0.0.1:7690/h/cap/" });
		vi.stubGlobal(
			"fetch",
			async () =>
				new Response(
					JSON.stringify({
						shares: [
							{
								id: "s1",
								url: "http://127.0.0.1:7690/share/s1",
								version: 0,
								createdAt: "2026-12-18T10:00:00Z",
							},
							{
								id: "s2",
								url: "http://127.0.0.1:7690/share/s2",
								version: 2,
								createdAt: "2026-12-17T10:00:00Z",
								revokedAt: "2026-12-18T11:00:00Z",
							},
						],
					}),
					{ headers: { "Content-Type": "application/json" } },
				),
		);
		try {
			const list = await listShares({ url: "/artifacts/t/shares", version: 2, scopes: [] });
			expect(list.shares.map((s) => s.id)).toEqual(["s1"]);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe("copyText", () => {
	it("uses the clipboard when the page has one", async () => {
		let got = "";
		const { doc } = fakeDocument(true, {
			writeText: async (text: string) => {
				got = text;
			},
		});
		expect(await copyText(doc, "the link")).toBe(true);
		expect(got).toBe("the link");
	});

	it("falls back to a field and execCommand when navigator.clipboard is missing", async () => {
		const { doc } = fakeDocument(true);
		expect(await copyText(doc, "the link")).toBe(true);
		const refusing = fakeDocument(false).doc;
		expect(await copyText(refusing, "the link")).toBe(false);
	});
});
