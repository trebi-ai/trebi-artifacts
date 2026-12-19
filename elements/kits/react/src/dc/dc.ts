// dc.js: the reader of a Design board (.dc.html). The host adds it to each board of Claude
// Design in place of the runtime of claude.ai. It reads the template, hoists the helmet, runs
// the logic class and mounts it. On files.changed it compiles the template again with the same
// component, so the state stays; a change of the script posts page.remount.
import { Component, createElement, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { loadedImports, setFolder } from "./imports";
import { installLinks } from "./links";
import { type DCLogic, errorBox, loadLogic, post, reportError } from "./logic";
import { compile, type DomNode, diffTrees, type Node, parseBoard, propsOf } from "./template";

type Dict = Record<string, unknown>;

// A literal, not an import: the entry stays free of the protocol chunk.
const PROTOCOL = "trebi-artifact/1";

// The page has its own runtime for the live view: board.js leaves files.changed to it.
document.documentElement.setAttribute("data-dc", "");

/** The parts of the board, as the document holds them. */
function readDocument(): { tree: Node[]; template: string; script: string; props: Dict } | null {
	const root = document.querySelector("x-dc");
	if (!root) return null;
	const script = document.querySelector("script[data-dc-script]");
	hoist(root);
	return {
		tree: compile(root as unknown as DomNode),
		template: root.innerHTML,
		script: script?.textContent ?? "",
		props: propsOf(script?.getAttribute("data-props") ?? null),
	};
}

/** Moves the tags of the helmet to the head: styles, the fonts of Google and meta tags. */
function hoist(root: Element): void {
	const helmet = root.querySelector("helmet");
	if (!helmet) return;
	for (const n of [...helmet.children]) {
		const tag = n.tagName.toLowerCase();
		const keep =
			tag === "style" ||
			tag === "meta" ||
			(tag === "link" &&
				n.getAttribute("rel") === "stylesheet" &&
				(n.getAttribute("href") ?? "").startsWith("https://fonts.googleapis.com/"));
		if (keep) document.head.append(n);
	}
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
	state: { error: Error | null } = { error: null };

	static getDerivedStateFromError(error: Error) {
		return { error };
	}

	componentDidCatch(error: Error, _info: ErrorInfo): void {
		reportError(error);
	}

	render(): ReactNode {
		return this.state.error ? errorBox(this.state.error) : this.props.children;
	}
}

interface ViewProps {
	Comp: typeof DCLogic;
	tree: Node[];
	props: Dict;
}

/** Mounts the logic class on the tree of the moment. The class is the same at each change. */
class View extends Component<ViewProps, unknown> {
	render(): ReactNode {
		const { Comp, tree, props } = this.props;
		Comp.tree = tree;
		return createElement(Comp, props);
	}
}

const frame = document.querySelector("x-dc");
const scriptTag = document.querySelector("script[data-dc-script]");
const parts = readDocument();
if (parts) {
	setFolder(new URL(location.href));
	installLinks(window);
	const Comp = loadLogic(parts.script);
	let current = { Comp, ...parts };
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	frame?.remove();
	scriptTag?.remove();
	const draw = (): void => root.render(createElement(Boundary, null, createElement(View, current)));
	draw();

	/** True when a path of the bundle is this board. */
	const isMine = (p: string): boolean =>
		location.pathname.endsWith(`/${p.split("/").map(encodeURIComponent).join("/")}`);

	/** True when a path of the bundle is a file that an import loaded. */
	const isImported = (p: string): boolean => {
		const suffix = `/${p.split("/").map(encodeURIComponent).join("/")}`;
		for (const href of loadedImports().keys())
			if (new URL(href).pathname.endsWith(suffix)) return true;
		return false;
	};

	const read = (url: string): Promise<string> =>
		fetch(url, { cache: "no-store" }).then(
			(r) => (r.ok ? r.text() : ""),
			() => "",
		);

	const changed = async (paths: string[]): Promise<void> => {
		if (paths.some(isMine)) {
			const next = parseBoard(await read(location.href));
			if (!next) return;
			if (next.script !== current.script) return post("page.remount");
			if (next.template === current.template) return;
			const changes = diffTrees(current.tree, next.tree);
			current = { ...current, tree: next.tree, template: next.template };
			draw();
			post("page.patched", { changes });
			return;
		}
		let again = false;
		for (const p of paths) {
			if (!isImported(p)) continue;
			const suffix = `/${p.split("/").map(encodeURIComponent).join("/")}`;
			for (const [href, loaded] of loadedImports()) {
				if (!new URL(href).pathname.endsWith(suffix)) continue;
				const next = parseBoard(await read(href));
				if (!next) continue;
				if (next.script !== loaded.script) return post("page.remount");
				if (next.template !== loaded.template) {
					loaded.tree = next.tree;
					loaded.template = next.template;
					again = true;
				}
			}
		}
		if (again) draw();
	};

	/** Shows a change: scrolls to the node and outlines it, as the live patch of a page does. */
	const jump = (target: string): void => {
		const esc = CSS.escape(target);
		// A change inside a loop names the node of the template: the nodes of its items start with it.
		const el = (document.querySelector(`[data-dc-id="${esc}"]`) ??
			document.querySelector(`[data-dc-id^="${esc}."]`)) as HTMLElement | null;
		if (!el) return;
		const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
		el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
		const style = el.style;
		style.outline = "2px solid currentColor";
		style.outlineOffset = "2px";
		setTimeout(() => {
			style.outline = "";
			style.outlineOffset = "";
		}, 1200);
	};

	addEventListener("message", (ev: MessageEvent) => {
		const d = ev.data as {
			v?: unknown;
			type?: unknown;
			name?: unknown;
			data?: { paths?: unknown; target?: unknown };
		} | null;
		if (d?.v !== PROTOCOL || d.type !== "event") return;
		if (d.name === "files.changed")
			void changed(Array.isArray(d.data?.paths) ? (d.data.paths as string[]) : []);
		else if (d.name === "live.jump" && typeof d.data?.target === "string") jump(d.data.target);
	});
}
