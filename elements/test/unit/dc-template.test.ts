import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { render } from "../../kits/react/src/dc/render";
import {
	compile,
	diffTrees,
	parseHole,
	parseParts,
	propsOf,
} from "../../kits/react/src/dc/template";
import { el, xdc } from "../helpers/dcDom";

// The template of a Design board: the holes, the literals, the loops and the conditions, read
// once into a tree and rendered with the values of the logic class.

const html = (
	tree: ReturnType<typeof compile>,
	vals: Record<string, unknown>,
	self?: object,
): string => renderToStaticMarkup(createElement("div", null, ...render(tree, vals, {}, self)));

describe("dc template", () => {
	it("reads the holes, the literals and a mixed text", () => {
		const tree = compile(
			xdc(
				el(
					"p",
					{},
					"Hello {{user.name}}! You have {{ count }} items: {{ 4 }} {{ true }} {{ 'two' }} {{ null }}{{false}}",
				),
			),
		);
		expect(html(tree, { user: { name: "Ada" }, count: 3 })).toBe(
			`<div><p data-dc-id="0">Hello Ada! You have 3 items: 4 two </p></div>`,
		);
	});

	it("keeps the value of one lookup alone and joins a mixed text", () => {
		const tree = compile(xdc(el("b", {}, "{{n}}"), el("i", {}, "{{n}} items")));
		expect(html(tree, { n: 0 })).toBe(
			`<div><b data-dc-id="0">0</b><i data-dc-id="1">0 items</i></div>`,
		);
	});

	it("reads the attributes: class, for, a style text, a boolean and an event", () => {
		const go = () => {};
		const tree = compile(
			xdc(
				el("label", { for: "a", class: "row {{cls}}" }, "Name"),
				el("input", {
					id: "a",
					disabled: "{{ locked }}",
					style: "border-radius: 4px; -webkit-x: 1; color: red",
				}),
				el("button", { type: "button", onClick: "{{go}}", "aria-pressed": "{{on}}" }, "Go"),
				el("a", { href: "{{ link }}", "hint-color": "red" }, "Link"),
			),
		);
		const out = render(tree, { cls: "on", locked: true, go, on: false, link: undefined });
		const label = out[0] as { props: Record<string, unknown> };
		expect(label.props.htmlFor).toBe("a");
		expect(label.props.className).toBe("row on");
		const input = out[1] as { props: Record<string, unknown> };
		expect(input.props.disabled).toBe(true);
		expect(input.props.style).toEqual({ borderRadius: "4px", WebkitX: "1", color: "red" });
		const button = out[2] as { props: Record<string, unknown> };
		expect(button.props.onClick).toBe(go);
		expect(button.props["aria-pressed"]).toBe(false);
		const a = out[3] as { props: Record<string, unknown> };
		expect(a.props.href).toBeUndefined();
		expect(a.props["hint-color"]).toBeUndefined();
	});

	it("gives $index and the item of a loop, and nothing for an empty list", () => {
		const tree = compile(
			xdc(
				el(
					"ul",
					{},
					el("sc-for", { list: "{{items}}", as: "x" }, el("li", {}, "{{x}}-{{ $index }}")),
				),
			),
		);
		expect(html(tree, { items: ["a", "b"] })).toBe(
			`<div><ul data-dc-id="0"><li data-dc-id="0.0.0.0">a-0</li><li data-dc-id="0.0.1.0">b-1</li></ul></div>`,
		);
		expect(html(tree, { items: [] })).toBe(`<div><ul data-dc-id="0"></ul></div>`);
	});

	it("shows the hint placeholders of a loop while the list is undefined", () => {
		const tree = compile(
			xdc(
				el(
					"sc-for",
					{ list: "{{tiles}}", as: "t", "hint-placeholder-count": "2" },
					el("b", {}, "x"),
				),
			),
		);
		expect(html(tree, {})).toBe(
			`<div><b data-dc-id="0.0.0">x</b><b data-dc-id="0.1.0">x</b></div>`,
		);
		expect(html(tree, { tiles: [1] })).toBe(`<div><b data-dc-id="0.0.0">x</b></div>`);
	});

	it("reads sc-if true, false and the hint of an undefined value", () => {
		const tree = compile(
			xdc(
				el("sc-if", { value: "{{on}}" }, el("b", {}, "Yes")),
				el(
					"sc-if",
					{ value: "{{missing}}", "hint-placeholder-val": "{{ true }}" },
					el("i", {}, "Hint"),
				),
			),
		);
		expect(html(tree, { on: true })).toBe(
			`<div><b data-dc-id="0.0">Yes</b><i data-dc-id="1.0">Hint</i></div>`,
		);
		expect(html(tree, { on: false, missing: false })).toBe(`<div></div>`);
	});

	it("finds a value in the scope, then the values, then the component", () => {
		const self = { shout: () => "HEY", name: "Sam" };
		const tree = compile(
			xdc(
				el("p", {}, "{{name}}: {{shout}}"),
				el("sc-for", { list: "{{list}}", as: "name" }, el("b", {}, "{{name}}")),
			),
		);
		expect(html(tree, { list: ["x"] }, self)).toBe(
			`<div><p data-dc-id="0">Sam: HEY</p><b data-dc-id="1.0.0">x</b></div>`,
		);
	});

	it("reads a dc-import with its attributes", () => {
		const tree = compile(
			xdc(el("dc-import", { name: "Card", "dish-title": "{{t}}", "hint-size": "10px,20px" })),
		);
		expect(tree).toEqual([
			{
				t: "import",
				name: "Card",
				attrs: [
					{ name: "name", parts: ["Card"] },
					{ name: "dish-title", parts: [{ path: "t" }] },
					{ name: "hint-size", parts: ["10px,20px"] },
				],
			},
		]);
	});

	it("reads the parts of a hole", () => {
		expect(parseHole("true")).toEqual({ lit: true });
		expect(parseHole(" false ")).toEqual({ lit: false });
		expect(parseHole("4.5")).toEqual({ lit: 4.5 });
		expect(parseHole('"two words"')).toEqual({ lit: "two words" });
		expect(parseHole("$index")).toEqual({ path: "$index" });
		expect(parseHole("a.b.c")).toEqual({ path: "a.b.c" });
		expect(parseHole("a ? b : c")).toEqual({ path: "a?b:c" });
		expect(parseParts("  \n  ")).toEqual([]);
		expect(parseParts("a {{ b }}\n c")).toEqual(["a ", { path: "b" }, " c"]);
	});

	it("reads the props of data-props: the default of each prop, and no $preview", () => {
		expect(
			propsOf('{"theme":{"editor":"enum","default":"dark"},"$preview":{"width":800,"height":600}}'),
		).toEqual({ theme: "dark" });
		expect(propsOf("not json")).toEqual({});
		expect(propsOf(null)).toEqual({});
	});

	it("finds the nodes that differ between two trees", () => {
		const a = compile(
			xdc(
				el("p", { class: "a" }, "One"),
				el("b", {}, "Two"),
				el("sc-for", { list: "{{x}}", as: "i" }, el("i", {}, "old")),
			),
		);
		const b = compile(
			xdc(
				el("p", { class: "a" }, "One"),
				el("b", {}, "Three"),
				el("sc-for", { list: "{{x}}", as: "i" }, el("i", {}, "new")),
			),
		);
		expect(diffTrees(a, b)).toEqual([
			{ kind: "text", label: "Three", target: "1" },
			{ kind: "text", label: "new", target: "2.0" },
		]);
		expect(diffTrees(a, a)).toEqual([]);
	});
});
