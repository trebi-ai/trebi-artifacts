// The child boards of a Design board. `<dc-import name="Card" host="server">` fetches
// Card.dc.html from the folder of the board, compiles it once, and mounts its logic class
// with the attributes as props (kebab to camel). A cycle of imports stops at depth 8.
import { Component, type ContextType, createContext, createElement, type ReactNode } from "react";
import { type DCLogic, errorBox, loadLogic, reportError } from "./logic";
import { sizeOf } from "./render";
import { type Node, parseBoard } from "./template";

type Dict = Record<string, unknown>;

/** A board that an import loaded. */
export interface Loaded {
	href: string;
	template: string;
	script: string;
	tree: Node[];
	Comp: typeof DCLogic;
}

/** The depth at which a chain of imports stops. */
export const maxDepth = 8;

const cache = new Map<string, Loaded>();
let folder: URL | null = null;

/** The folder of the board: the imports are its files. A new folder empties the cache. */
export function setFolder(url: URL): void {
	folder = new URL("./", url);
	cache.clear();
}

/** The boards that the imports of this page loaded. */
export const loadedImports = (): Map<string, Loaded> => cache;

/** The URL of the board that an import names, or null with no folder. */
export function hrefOf(name: string): string | null {
	if (!folder) return null;
	try {
		return new URL(`${name}.dc.html`, folder).href;
	} catch {
		return null;
	}
}

/** True when the chain of imports comes back to href, or is too deep. */
export const stuck = (chain: readonly string[], href: string): boolean =>
	chain.includes(href) || chain.length >= maxDepth;

/** The message of a chain that stops, or null. */
export function cycleError(chain: readonly string[], name: string): string | null {
	const href = hrefOf(name);
	return href && stuck(chain, href) ? `Import cycle: ${name}.dc.html` : null;
}

/** Reads a child board and keeps it. */
export async function loadImport(href: string): Promise<Loaded> {
	const hit = cache.get(href);
	if (hit) return hit;
	const res = await fetch(href, { cache: "no-store" });
	if (!res.ok) throw new Error(`Could not read ${href.split("/").pop() ?? href} (${res.status}).`);
	const board = parseBoard(await res.text());
	if (!board) throw new Error(`${href.split("/").pop() ?? href} is not a Design board.`);
	const Comp = loadLogic(board.script);
	Comp.tree = board.tree;
	const loaded: Loaded = {
		href,
		template: board.template,
		script: board.script,
		tree: board.tree,
		Comp,
	};
	cache.set(href, loaded);
	return loaded;
}

export const ImportChain = createContext<readonly string[]>([]);
const Chain = ImportChain;

interface ImportProps {
	name: string;
	props: Dict;
	hint?: ReactNode;
	"data-dc-id"?: string;
}

interface ImportState {
	status: "loading" | "ok" | "error";
	loaded: Loaded | null;
	error: unknown;
}

/** The box of a `dc-import` while the board loads, the board, or its error box. */
export class DCImport extends Component<ImportProps, ImportState> {
	static contextType = Chain;
	declare context: ContextType<typeof Chain>;
	state: ImportState = { status: "loading", loaded: null, error: null };

	componentDidMount(): void {
		void this.#load();
	}

	componentDidUpdate(prev: ImportProps): void {
		if (prev.name !== this.props.name) void this.#load();
	}

	async #load(): Promise<void> {
		const href = hrefOf(this.props.name);
		if (!href)
			return this.#fail(new Error(`The board has no folder for ${this.props.name}.dc.html.`));
		const cycle = cycleError(this.context, this.props.name);
		if (cycle) return this.#fail(new Error(cycle));
		try {
			this.setState({ status: "ok", loaded: await loadImport(href), error: null });
		} catch (err) {
			this.#fail(err);
		}
	}

	#fail(err: unknown): void {
		reportError(err);
		this.setState({ status: "error", loaded: null, error: err });
	}

	render(): ReactNode {
		const { loaded, status, error } = this.state;
		if (status === "ok" && loaded) {
			loaded.Comp.tree = loaded.tree;
			return createElement(
				Chain.Provider,
				{ value: [...this.context, loaded.href] },
				createElement(loaded.Comp, this.props.props),
			);
		}
		if (status === "error") return errorBox(error);
		return createElement(
			"div",
			{
				"data-dc-loading": this.props.name,
				style: { boxSizing: "border-box", ...sizeOf(String(this.props.hint ?? "")) },
			},
			`Loading ${this.props.name}…`,
		);
	}
}
