// The sync with the host that live.js and board.js share: the baseline of the next diff at load,
// page.live, and the events of the host that need the patch chunk. It uses literals, as
// escape.ts does, so that each entry stays under its budget. The patch code is the lazy chunk.
import type { LiveState, PatchModule } from "./patch";

export const PROTOCOL = "trebi-artifact/1";
export const state: LiveState = { baseline: "", version: 0, targets: new Map() };
let chunk: Promise<PatchModule> | null = null;

/** Posts an event to the parent window: the host page, or the canvas viewer for a board. */
export function post(name: string, data?: unknown): void {
	const frame: Record<string, unknown> = { v: PROTOCOL, type: "event", name };
	if (data !== undefined) frame.data = data;
	parent.postMessage(frame, "*");
}

/** The patch code, loaded once, and only when the host sends an event that needs it. */
export const lazy = (): Promise<PatchModule> => (chunk ??= import("./patch"));

/** The frame is an event of the protocol. */
export function isEvent(d: unknown): d is { name?: unknown; data?: unknown } {
	if (!d || typeof d !== "object") return false;
	const f = d as { v?: unknown; type?: unknown };
	return f.v === PROTOCOL && f.type === "event";
}

/**
 * Reads the source of this load and keeps it as the baseline of the next diff, then says that
 * the page can patch. From then on, files.changed starts a patch and live.jump shows a change
 * of the last one. A page from a type has its own runtime for the live view (OVERSIRE-1009):
 * it gets the files, and the chunk stays away.
 */
export function sync(): void {
	addEventListener("message", (ev: MessageEvent) => {
		const d = ev.data;
		if (!isEvent(d) || (d.name !== "files.changed" && d.name !== "live.jump")) return;
		if (d.name === "files.changed" && document.documentElement.hasAttribute("data-dc")) return;
		void lazy().then((m) => m.onHost(d.name as "files.changed", d.data, state));
	});
	fetch(location.href, { cache: "no-store" })
		.then(
			(r) => (r.ok ? r.text() : ""),
			() => "",
		)
		.then((text) => {
			if (text) {
				state.baseline = text;
				post("page.live", { patch: true });
			}
		});
}
