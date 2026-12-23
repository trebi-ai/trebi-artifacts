// The actions of a page that the chat of an app can run. They change only what the page shows.
import type { JsonSchema, PageActionDef } from "./protocol";

export interface PageActionSpec {
	title: string;
	description?: string;
	input?: JsonSchema;
	run(input: unknown): unknown | Promise<unknown>;
	undo?(): void;
}

const NAME = /^[a-z][a-z0-9_]{0,31}$/;
const defined = new Map<string, PageActionSpec>();
const listeners = new Set<() => void>();
const changed = () => {
	for (const fn of listeners) fn();
};

export const actions = {
	/** It returns a function that removes the action. */
	define(name: string, action: PageActionSpec): () => void {
		if (!NAME.test(name)) throw new Error(`bad page action name ${name}`);
		if (defined.has(name)) throw new Error(`the page action ${name} is already defined`);
		defined.set(name, action);
		changed();
		return () => {
			if (defined.get(name) === action && defined.delete(name)) changed();
		};
	},
	/** Calls `fn` after each define and remove. It returns a function that stops it. */
	subscribe(fn: () => void): () => void {
		listeners.add(fn);
		return () => listeners.delete(fn);
	},
	list(): PageActionDef[] {
		return [...defined].map(([name, { title, description, input }]) => ({
			name,
			title,
			description,
			input,
		}));
	},
	/** Runs one action. The result has the shape that `onCall` of `chat.attach` returns. */
	async run(name: string, input: unknown): Promise<{ output?: unknown; undo?: () => void }> {
		const action = defined.get(name);
		if (!action) throw new Error(`no page action ${name}`);
		return { output: await action.run(input), undo: action.undo?.bind(action) };
	},
};
