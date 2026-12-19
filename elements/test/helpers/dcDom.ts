// A small fake of the DOM that compile reads: an element with a tag and attributes, or a text.
export interface FakeNode {
	nodeType: number;
	nodeName?: string;
	textContent: string;
	childNodes: FakeNode[];
	attributes?: { name: string; value: string }[];
}

export const el = (
	tag: string,
	attrs: Record<string, string> = {},
	...kids: (FakeNode | string)[]
): FakeNode => ({
	nodeType: 1,
	nodeName: tag.toUpperCase(),
	textContent: "",
	attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
	childNodes: kids.map((k) =>
		typeof k === "string" ? { nodeType: 3, textContent: k, childNodes: [] } : k,
	),
});

export const xdc = (...kids: (FakeNode | string)[]): FakeNode => el("x-dc", {}, ...kids);
