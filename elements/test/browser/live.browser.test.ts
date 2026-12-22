import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveFrame } from "../../src/runtime/protocol";
import { type LiveHandle, live } from "../../src/runtime/records";

/** A stand-in for the live socket of the daemon. */
class Socket {
	static all: Socket[] = [];
	closed = false;
	onmessage: ((e: { data: string }) => void) | null = null;
	onclose: ((e: { code: number }) => void) | null = null;
	constructor(readonly url: string) {
		Socket.all.push(this);
	}
	send(frame: Partial<LiveFrame>) {
		this.onmessage?.({ data: JSON.stringify(frame) });
	}
	close() {
		this.closed = true;
	}
}

function show(visible: boolean) {
	Object.defineProperty(document, "hidden", { value: !visible, configurable: true });
	document.dispatchEvent(new Event("visibilitychange"));
}

const last = () => Socket.all.at(-1) as Socket;
let handle: LiveHandle;
const changes: LiveFrame[] = [];
const resyncs: number[] = [];

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("WebSocket", Socket);
	Socket.all = [];
	changes.length = 0;
	resyncs.length = 0;
	show(true);
	handle = live("/apps/garage/", {
		records: ["car", "service"],
		onChange: (f) => changes.push(f),
		onResync: (seq) => resyncs.push(seq),
	});
});
afterEach(() => {
	handle.close();
	Reflect.deleteProperty(document, "hidden");
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("live", () => {
	it("closes when the page hides, and opens after the last seq when it shows", () => {
		expect(last().url).toBe(`ws://${location.host}/apps/garage/_trebi/live?records=car%2Cservice`);
		last().send({ type: "hello", seq: 120 });
		last().send({ type: "change", seq: 121, record: "car", id: "rec_1" });
		expect(changes.map((f) => f.seq)).toEqual([121]);
		show(false);
		expect(last().closed).toBe(true);
		vi.advanceTimersByTime(60_000);
		expect(Socket.all).toHaveLength(1);
		show(true);
		expect(Socket.all).toHaveLength(2);
		expect(new URL(last().url).searchParams.get("after")).toBe("121");
	});

	it("opens again 0.5 to 3 s after a close for a new version", () => {
		for (const random of [0, 0.999]) {
			vi.spyOn(Math, "random").mockReturnValue(random);
			const count = Socket.all.length;
			last().send({ type: "hello", seq: 1 });
			last().onclose?.({ code: 1012 });
			vi.advanceTimersByTime(499);
			expect(Socket.all).toHaveLength(count);
			vi.advanceTimersByTime(2501);
			expect(Socket.all).toHaveLength(count + 1);
			vi.restoreAllMocks();
		}
	});

	it("tells the page to read again on resync", () => {
		last().send({ type: "resync", seq: 500 });
		expect(resyncs).toEqual([500]);
	});
});
