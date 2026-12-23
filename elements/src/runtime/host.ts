// The messages between an app page and the app around it. See "App pages" in contract/CONTRACT.md.
import { actions } from "./actions";

export interface HostState {
	/** The host shows its own chat with an agent. */
	readonly agent: boolean;
	subscribe(fn: () => void): () => void;
}

type HostMessage = { trebi?: unknown; type?: string } & {
	agent?: boolean;
	call_id?: string;
	name?: string;
	input?: unknown;
};

/** Talks to the frame parent. The frame-ancestors rule of the app page limits who that can be. */
export function connectHost(win: Window): HostState {
	const host = win.parent;
	const listeners = new Set<() => void>();
	const undos = new Map<string, () => void>();
	let agent = false;
	let greeted = false;
	let queued = false;
	let reloading = false;
	// The origin of the parent is not known.
	const post = (msg: object) => host.postMessage({ trebi: "page", ...msg }, "*");

	// A timer: t-app takes the new route first, and many defines make one message.
	const tell = () => {
		if (!greeted || queued) return;
		queued = true;
		setTimeout(() => {
			queued = false;
			const route = (win.document.querySelector("t-app") as TAppRoute | null)?.route;
			const view = route
				? [route.view, route.id].filter(Boolean).join("/")
				: win.location.hash.replace(/^#\/?|\?.*$/g, "");
			post({ type: "actions", view, actions: actions.list() });
		});
	};

	const run = async (call_id: string, name: string, input: unknown) => {
		try {
			const { output, undo } = await actions.run(name, input);
			if (undo) undos.set(call_id, undo);
			post({ type: "result", call_id, ok: true, output, undo: !!undo });
		} catch (err) {
			post({ type: "result", call_id, ok: false, error: (err as Error).message });
		}
	};

	// A reload would lose what the person typed.
	const reload = () => {
		const forms = "t-sheet[open] :is(form, t-form, t-record-form)";
		if (win.document.querySelector(forms)) setTimeout(reload, 500);
		else win.location.reload();
	};

	win.addEventListener("message", (e: MessageEvent) => {
		const m = e.data as HostMessage | null;
		if (e.source !== host || m?.trebi !== "host") return;
		if (m.type === "hello") {
			greeted = true;
			if (agent !== !!m.agent) {
				agent = !!m.agent;
				for (const fn of listeners) fn();
			}
			tell();
		} else if (m.type === "run") void run(m.call_id as string, m.name as string, m.input);
		else if (m.type === "undo") {
			undos.get(m.call_id as string)?.();
			undos.delete(m.call_id as string);
		} else if (m.type === "reload" && !reloading) {
			reloading = true;
			reload();
		}
	});
	win.addEventListener("hashchange", tell);
	actions.subscribe(tell);
	post({ type: "ready" });

	return {
		get agent() {
			return agent;
		},
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
	};
}

type TAppRoute = { route?: { view: string; id?: string } };
