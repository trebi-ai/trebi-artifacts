// A fake SSE source and a fake bridge for the tests of the chat client.
import { vi } from "vitest";
import type { Bridge } from "../../src/runtime/bridge";
import { BridgeChat } from "../../src/runtime/capabilities";
import type { CallRequest, ChatFrame } from "../../src/runtime/protocol";

export class FakeSource {
	static all: FakeSource[] = [];
	closed = false;
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	#listeners: ((e: MessageEvent) => void)[] = [];
	constructor(readonly url: string) {
		FakeSource.all.push(this);
	}
	addEventListener(_type: string, fn: (e: MessageEvent) => void) {
		this.#listeners.push(fn);
	}
	close() {
		this.closed = true;
	}
	push(frame: Partial<ChatFrame>) {
		for (const fn of this.#listeners) fn({ data: JSON.stringify(frame) } as MessageEvent);
	}
}

/**
 * A chat client on the fake source. `sent` holds each request of the bridge, and `replies`
 * gives the result of a method.
 */
export function fakeChat(replies: Record<string, (args: never) => unknown> = {}) {
	FakeSource.all = [];
	vi.stubGlobal("EventSource", FakeSource);
	const sent: CallRequest[] = [];
	let attaches = 0;
	const bridge = {
		request: async (req: CallRequest) => {
			sent.push(req);
			const reply = replies[req.method];
			if (reply) return reply((req as { args?: unknown }).args as never);
			return req.method === "chat.attach" ? { attach_id: `att_${++attaches}` } : {};
		},
	} as unknown as Bridge;
	return { sent, chat: new BridgeChat(bridge, "/apps/cars/") };
}
