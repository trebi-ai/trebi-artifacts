import { describe, expect, it } from "vitest";
import {
	cycleError,
	ImportChain,
	maxDepth,
	setFolder,
	stuck,
} from "../../kits/react/src/dc/imports";
import { camel, importProps, lookup, parseStyle, sizeOf } from "../../kits/react/src/dc/render";
import type { Attr } from "../../kits/react/src/dc/template";

// The child boards: the props of an import, the chain that stops a cycle, and the readers
// of a style text and a size.

const attrs = (a: Record<string, string>): Attr[] =>
	Object.entries(a).map(([name, value]) => ({ name, parts: [{ lit: value }] }));

describe("dc imports", () => {
	it("turns the attributes into props, kebab to camel", () => {
		const pick = () => {};
		const props = importProps(
			[
				...attrs({
					name: "Card",
					host: "server",
					"dish-title": "Risotto",
					"hint-size": "10px,20px",
					"aria-label": "A",
				}),
				{ name: "on-pick", parts: [{ path: "pick" }] },
			],
			{},
			{ pick },
		);
		expect(props).toEqual({
			host: "server",
			dishTitle: "Risotto",
			"aria-label": "A",
			onPick: pick,
		});
		expect(camel("host-name")).toBe("hostName");
	});

	it("stops a cycle and a chain that is too deep", () => {
		setFolder(new URL("https://example.test/a/1/Main.dc.html"));
		expect(stuck([], "x")).toBe(false);
		expect(stuck(["a", "b"], "a")).toBe(true);
		expect(
			stuck(
				Array.from({ length: maxDepth }, (_, i) => String(i)),
				"x",
			),
		).toBe(true);
		expect(cycleError(["https://example.test/a/1/Card.dc.html"], "Card")).toBe(
			"Import cycle: Card.dc.html",
		);
		expect(cycleError(["https://example.test/a/1/Other.dc.html"], "Card")).toBeNull();
		expect(ImportChain).toBeDefined();
	});

	it("reads a style text and the size of an import", () => {
		expect(parseStyle("border-radius: 4px; color: red;; -webkit-x: 1")).toEqual({
			borderRadius: "4px",
			color: "red",
			WebkitX: "1",
		});
		expect(parseStyle("broken")).toEqual({});
		expect(sizeOf("1320px,980px")).toEqual({ width: "1320px", height: "980px" });
		expect(sizeOf("100%")).toEqual({});
		expect(sizeOf(undefined)).toEqual({});
	});

	it("reads a dotted path with a null on the way", () => {
		const vals = { a: { b: null }, fn: () => 1 };
		expect(lookup("a.b.c", {}, vals)).toBeUndefined();
		expect(lookup("a.b", {}, vals)).toBeNull();
		expect(lookup("fn", {}, vals)).toBe(vals.fn);
		expect(lookup("x", { x: 1 }, vals)).toBe(1);
		expect(lookup("$index", { $index: 3 }, vals)).toBe(3);
	});
});
