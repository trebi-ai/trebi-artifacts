// The events between a test and a page in a frame. The test plays the host of the page.
import { PROTOCOL } from "../../src/runtime/protocol";

export interface Sent {
	got: string;
	data: unknown;
}

/** Sends an event of the host to the page. */
export function host(win: Window, name: string, data?: unknown): void {
	win.postMessage({ v: PROTOCOL, type: "event", name, data }, "*");
}

/** Runs the command of the page and gives the next `count` events that it sends to its parent. A wait that ends gives the events that came. */
export function sent(win: Window, count: number, run: () => void, ms = 3000): Promise<Sent[]> {
	return new Promise((resolve) => {
		const got: Sent[] = [];
		const on = (e: MessageEvent) => {
			const d = e.data as { v?: string; type?: string; name?: string; data?: unknown } | null;
			if (e.source !== win || d?.v !== PROTOCOL || d.type !== "event") return;
			got.push({ got: d.name ?? "", data: d.data });
			if (got.length < count) return;
			clearTimeout(timer);
			removeEventListener("message", on);
			resolve(got);
		};
		const timer = setTimeout(() => {
			removeEventListener("message", on);
			resolve(got);
		}, ms);
		addEventListener("message", on);
		run();
	});
}

/** Waits for the events of the page or gives the ones that came in the wait: the absence of an event is a result too. */
export const quiet = (win: Window, run: () => void) => sent(win, 1, run, 400).then((got) => got);
