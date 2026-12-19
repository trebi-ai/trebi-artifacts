import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DCLogic, loadLogic } from "../../kits/react/src/dc/logic";
import { compile } from "../../kits/react/src/dc/template";
import { el, xdc } from "../helpers/dcDom";

// The logic class of a board: the script runs with new Function, the class keeps the state
// of the board, and an error gives the error box and page.error.

const sent: { name: string; data?: unknown }[] = [];
beforeEach(() => {
	sent.length = 0;
	vi.stubGlobal("window", {});
	vi.stubGlobal("parent", {
		postMessage: (frame: { name: string; data?: unknown }) => sent.push(frame),
	});
});
afterEach(() => vi.unstubAllGlobals());

describe("dc logic", () => {
	it("runs the script and gives a class of DCLogic", () => {
		const Comp = loadLogic(`class Component extends DCLogic {
  constructor(p) { super(p); this.state = { n: 1 }; }
  bump() { this.setState({ n: this.state.n + 1 }); }
  renderVals() { return { n: this.state.n, double: this.state.n * 2 }; }
}`);
		expect(Comp.prototype instanceof DCLogic).toBe(true);
		Comp.tree = compile(xdc(el("p", {}, "{{n}} and {{double}}")));
		const inst = new Comp({});
		expect(inst.state).toEqual({ n: 1 });
		expect(inst.renderVals()).toEqual({ n: 1, double: 2 });
		expect(renderToStaticMarkup(inst.render())).toBe('<p data-dc-id="0">1 and 2</p>');
		// A change of the state renders again with the new values.
		inst.state = { n: 5 };
		expect(renderToStaticMarkup(inst.render())).toBe('<p data-dc-id="0">5 and 10</p>');
	});

	it("reads the props and the methods of the class in the template", () => {
		const Comp = loadLogic(`class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark' }; }
  shout() { return 'HEY'; }
}`);
		Comp.tree = compile(xdc(el("p", {}, "{{theme}} {{shout}}")));
		const inst = new Comp({ theme: "light" });
		expect(renderToStaticMarkup(inst.render())).toBe('<p data-dc-id="0">light HEY</p>');
		expect(renderToStaticMarkup(new Comp({}).render())).toBe('<p data-dc-id="0">dark HEY</p>');
	});

	it("a syntax error gives the error box and posts page.error", () => {
		const Failed = loadLogic("class Component extends DCLogic {");
		expect(Failed.prototype instanceof DCLogic).toBe(true);
		const box = renderToStaticMarkup(createElement(Failed, {}));
		expect(box).toContain('role="alert"');
		expect(box).toContain("Unexpected end of input");
		expect(sent.map((f) => f.name)).toEqual(["page.error"]);
		const first = sent[0] as { data: { message: string } };
		expect(first.data.message).toContain("Unexpected end of input");
	});

	it("a script with no Component gives the error box", () => {
		const Failed = loadLogic("var x = 1;");
		expect(renderToStaticMarkup(createElement(Failed, {}))).toContain("must declare");
		expect(sent).toHaveLength(1);
	});

	it("a class that does not extend DCLogic gives the error box", () => {
		const Failed = loadLogic("class Component extends React.Component {}");
		expect(renderToStaticMarkup(createElement(Failed, {}))).toContain("must declare");
	});

	it("a run error in renderVals throws to the boundary", () => {
		const Comp = loadLogic(
			`class Component extends DCLogic { renderVals() { throw new Error('boom'); } }`,
		);
		Comp.tree = compile(xdc(el("p", {}, "x")));
		expect(() => new Comp({}).render()).toThrow("boom");
	});

	it("a board with no tree renders nothing", () => {
		const Comp = loadLogic("class Component extends DCLogic {}");
		expect(renderToStaticMarkup(new Comp({}).render())).toBe("");
	});
});
