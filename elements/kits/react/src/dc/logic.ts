// The logic class of a Design board. The script of the board is a classic script that declares
// `class Component extends DCLogic`. loadLogic runs it and gives the class. A syntax error or
// a run error shows an error box in the board and posts page.error to the host.

import * as React from "react";
import { Component, createElement, type ReactNode } from "react";
import { render } from "./render";
import type { Node } from "./template";

type Dict = Record<string, unknown>;

// A literal, not an import: the entry stays free of the protocol chunk.
const PROTOCOL = "trebi-artifact/1";

/** Posts an event of trebi-artifact/1 to the parent window. A top window posts nothing. */
export function post(name: string, data?: unknown): void {
	if (parent === window) return;
	const frame: Dict = { v: PROTOCOL, type: "event", name };
	if (data !== undefined) frame.data = data;
	parent.postMessage(frame, "*");
}

/** Tells the host about a failure, as the event page.error of trebi-artifact/1. */
export function reportError(err: unknown): void {
	const e = err instanceof Error ? err : new Error(String(err));
	post("page.error", { message: e.message, ...(e.stack ? { stack: e.stack } : {}) });
}

/** A small error box in the board. */
export function errorBox(err: unknown): ReactNode {
	const message =
		err instanceof Error ? `${err.message}${err.stack ? `\n\n${err.stack}` : ""}` : String(err);
	return createElement(
		"pre",
		{
			role: "alert",
			"data-dc-error": "",
			style: {
				margin: 16,
				padding: 12,
				overflow: "auto",
				whiteSpace: "pre-wrap",
				border: "1px solid #e2703a",
				borderRadius: 8,
				background: "#fff6f2",
				color: "#a33",
				font: "12px/1.5 ui-monospace, Menlo, monospace",
			},
		},
		message,
	);
}

/**
 * The base class of the logic of a board. `renderVals()` gives the values of the template; the
 * React life cycle, `state` and `setState` work as on claude.ai.
 */
export class DCLogic extends Component<Dict, Dict> {
	/** The template of the board. The boot sets it on the class of each board. */
	static tree: Node[] | null = null;
	state: Dict = {};

	renderVals(): Dict {
		return {};
	}

	render(): ReactNode {
		const tree = (this.constructor as typeof DCLogic).tree;
		if (!tree) return null;
		const vals = this.renderVals();
		return render(tree, vals && typeof vals === "object" ? vals : {}, {}, this);
	}
}

/** Runs the script of a board and gives its class. An error gives a class that shows the box. */
export function loadLogic(src: string): typeof DCLogic {
	try {
		const make = new Function(
			"DCLogic",
			"React",
			`"use strict";\n${src}\n;return typeof Component === "undefined" ? undefined : Component;`,
		);
		const Comp = make(DCLogic, React) as unknown;
		if (
			typeof Comp !== "function" ||
			!((Comp as { prototype?: unknown }).prototype instanceof DCLogic)
		)
			throw new Error("The script of the board must declare `class Component extends DCLogic`.");
		return Comp as typeof DCLogic;
	} catch (err) {
		const real = err instanceof SyntaxError ? scriptError(src, err) : err;
		reportError(real);
		return failed(real);
	}
}

/**
 * The error of a script that does not parse. The wrapper of loadLogic adds tokens at the end,
 * so its message can name a token of the wrapper. The script alone gives the message of the
 * page: an indirect eval of a script that does not parse throws before it runs.
 */
function scriptError(src: string, err: unknown): unknown {
	try {
		new Function(src);
	} catch {
		try {
			// biome-ignore lint/security/noGlobalEval: a syntax check of the script of a board; it throws before it runs
			globalThis.eval(src);
		} catch (real) {
			return real;
		}
	}
	return err;
}

function failed(err: unknown): typeof DCLogic {
	return class Failed extends DCLogic {
		render(): ReactNode {
			return errorBox(err);
		}
	};
}
